"""Exercise the downloadable workflow itself with mock GitHub/review APIs."""
import contextlib
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

workflow = (Path(__file__).resolve().parents[1] / "client/public/ai-code-review.yml").read_text()
script = workflow.split("python3 - <<'PYTHON'\n", 1)[1].rsplit("          PYTHON", 1)[0]
module = {"__name__": "workflow_test"}
exec(compile("\n".join(line[10:] for line in script.splitlines()), "review-workflow", "exec"), module)

class WorkflowTest(unittest.TestCase):
    def setUp(self):
        self.sha = "a" * 40
        self.repo = "octocat/reviewer"
        self.event = {"pull_request":{"number":1,"head":{"sha":self.sha,"repo":{"full_name":self.repo}},
            "draft":False,"changed_files":1}}
        self.file = {"filename":"src/main.js","status":"modified","sha":"b"*40,"additions":1,
            "patch":"@@ -1 +1,2 @@\n function add(a,b) { return a-b; }\n+function same(x) { return x == 1; }"}
        self.requests = []
        self.posts = []
        self.pr_reads = 0

    def invoke(self, call=None, token="acr_pr_mock"):
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8") as event:
            json.dump(self.event,event); event.flush()
            with patch.dict(os.environ,{"GITHUB_REPOSITORY":self.repo,"GH_TOKEN":"gh_mock","REVIEW_TOKEN":token,"GITHUB_EVENT_PATH":event.name}):
                with patch.dict(module, {"call":call or self.call}):
                    with contextlib.redirect_stdout(io.StringIO()):
                        module["main"]()

    def call(self, url, token, data=None, github=False):
        self.requests.append((url, token, data, github))
        if url.endswith("/reviews?per_page=100"): return []
        if url.endswith("/files?per_page=100"): return [self.file]
        if url.endswith("/pulls/1"):
            self.pr_reads += 1
            return {"state":"open","head":{"sha":self.sha}}
        if "/git/blobs/" in url:
            import base64
            src = b"function add(a,b) { return a-b; }\nfunction same(x) { return x == 1; }"
            return {"encoding":"base64","size":len(src),"content":base64.b64encode(src).decode()}
        if url == module["API"]:
            return {"success":True,"data":{"analysis":"completed","omittedFindings":1,"issues":[
                {"source":"static","ruleId":"eqeqeq","severity":"low","title":"Loose equality","line":2,
                 "explanation":"@someone <img> [link](https://example.com)","suggestion":"Use strict equality."},
                {"source":"ai","severity":"high","title":"Old bug","line":1,"explanation":"Old","suggestion":"Old"},
            ]}}
        if url.endswith("/reviews"):
            self.posts.append(data)
            return {"id":1}
        self.fail("Unexpected URL")

    def test_inline_review_and_token_separation(self):
        self.invoke()
        self.assertEqual(len(self.posts),1)
        self.assertEqual(self.posts[0]["event"],"COMMENT")
        self.assertEqual(self.posts[0]["commit_id"],self.sha)
        self.assertEqual(len(self.posts[0]["comments"]),1)
        self.assertEqual(self.posts[0]["comments"][0]["line"],2)
        self.assertEqual(self.posts[0]["comments"][0]["side"],"RIGHT")
        self.assertNotIn("@someone",self.posts[0]["body"])
        self.assertNotIn("<img>",self.posts[0]["body"])
        self.assertNotIn("Old bug",self.posts[0]["body"])
        self.assertIn("Hybrid",self.posts[0]["body"])
        api = [r for r in self.requests if r[0] == module["API"]]
        self.assertEqual(api[0][2]["changedLines"],[2])
        self.assertEqual(api[0][1],"acr_pr_mock")
        self.assertTrue(all(r[1] == "gh_mock" for r in self.requests if r[3]))

    def test_invalid_patch_and_fork_are_skipped(self):
        self.file["additions"]=2
        self.invoke()
        self.assertFalse(any(r[0] == module["API"] for r in self.requests))
        self.requests.clear()
        self.event["pull_request"]["head"]["repo"]["full_name"]="fork/reviewer"
        self.invoke()
        self.assertEqual(self.requests,[])

    def test_no_secret_no_network(self):
        self.invoke(token="")
        self.assertEqual(self.requests,[])

    def test_stale_head_prevents_post(self):
        def changed(url, token, data=None, github=False):
            result=self.call(url,token,data,github)
            if url.endswith("/pulls/1") and self.pr_reads > 1:
                result["head"]["sha"]="c"*40
            return result
        self.invoke(changed)
        self.assertEqual(self.posts,[])

    def test_inline_validation_falls_back_to_summary(self):
        def reject(url,token,data=None,github=False):
            if url.endswith("/reviews") and "comments" in data:
                raise module["HttpError"](422)
            return self.call(url,token,data,github)
        self.invoke(reject)
        self.assertEqual(len(self.posts),1)
        self.assertNotIn("comments",self.posts[0])
        self.assertIn("Loose equality",self.posts[0]["body"])

    def test_path_and_hunk_validation(self):
        self.assertFalse(module["eligible"]("node_modules/code.js"))
        self.assertFalse(module["eligible"]("../file.js"))
        self.assertFalse(module["eligible"]("file.min.js"))
        self.assertEqual(module["additions"]("@@ -1,2 +1,2 @@\n-one\n+two\n keep",1),{1:"two"})

if __name__ == "__main__":
    unittest.main()
