process.env.JWT_SECRET = 'analytics-test-secret';
const request = require('supertest');
jest.mock('../src/models/Review',()=>({find:jest.fn()}));
const Review=require('../src/models/Review');
const app=require('../src/app');
const {generateToken}=require('../src/utils/token');
const account='507f1f77bcf86cd799439011';
const token=generateToken(account);
const auth=()=>request(app).get('/api/reviews/analytics').set('Authorization','Bearer '+token);
let chain;
beforeEach(()=>{
  jest.clearAllMocks();
  chain={select:jest.fn().mockReturnThis(),sort:jest.fn().mockReturnThis(),limit:jest.fn().mockReturnThis(),lean:jest.fn().mockResolvedValue([])};
  Review.find.mockReturnValue(chain);
});

test('analytics require login and invalid filters do not query database',async()=>{
  expect((await request(app).get('/api/reviews/analytics')).status).toBe(401);
  expect((await auth().query({range:'something'})).status).toBe(400);
  expect((await auth().query({language:['python','javascript']})).status).toBe(400);
  expect(Review.find).not.toHaveBeenCalled();
});

test('uses authenticated account scope, safe projection, bounded query and private no-store response',async()=>{
  chain.lean.mockResolvedValue([{_id:'saved',createdAt:new Date(),language:'javascript',score:93,sourceCode:'PRIVATE_SOURCE',
    scoreBreakdown:{quality:93},issues:[{type:'bug',source:'ai',severity:'medium',explanation:'PRIVATE_TEXT'}]}]);
  const response=await auth().query({range:'30',language:'javascript',mode:'legacy',user:'another-account'});
  expect(response.status).toBe(200);
  expect(response.headers['cache-control']).toBe('private, no-store');
  expect(Review.find).toHaveBeenCalledWith(expect.objectContaining({user:account,language:'javascript','staticAnalysis.scoreMode':{$nin:['hybrid-findings','ai-heuristics']}}));
  expect(Review.find.mock.calls[0][0].createdAt.$gte).toBeInstanceOf(Date);
  expect(chain.select).toHaveBeenCalledWith('language score scoreBreakdown createdAt staticAnalysis.scoreMode issues.type issues.severity issues.source issues.ruleId');
  expect(chain.sort).toHaveBeenCalledWith({createdAt:-1,_id:-1});
  expect(chain.limit).toHaveBeenCalledWith(1001);
  expect(response.body.data.summary).toMatchObject({reviewCount:1,averageScore:93,findingCount:1});
  expect(JSON.stringify(response.body)).not.toContain('PRIVATE_');
});

test('database errors do not expose raw errors or claim empty analytics',async()=>{
  chain.lean.mockRejectedValue(new Error('PRIVATE database credentials'));
  const response=await auth();
  expect(response.status).toBe(503);
  expect(response.body.success).toBe(false);
  expect(JSON.stringify(response.body)).not.toContain('PRIVATE');
});
