import './LoadingState.css';

export default function LoadingState({ label, variant = 'list' }) {
  return <div className={'loading-state loading-' + variant} role="status" aria-live="polite">
    <p>{label}</p>
    <div className="loading-shapes" aria-hidden="true">
      {variant === 'report' ? <>
        <div className="loading-panel"><div className="loading-circle"/><div className="loading-lines"><i/><i/></div></div>
        <div className="loading-panel loading-bars"><i/><i/><i/></div><div className="loading-panel loading-lines"><i/><i/><i/></div>
      </> : variant === 'analytics' ? <>
        <div className="loading-metrics">{Array.from({length:4},(_,i) => <div className="loading-panel loading-lines" key={i}><i/><i/></div>)}</div>
        <div className="loading-panel loading-chart">{Array.from({length:7},(_,i) => <i key={i} style={{height:[43,58,72,52,91,66,81][i]+'%'}}/>)}</div>
      </> : Array.from({length:3},(_,i) => <div className="loading-panel loading-lines" key={i}><i/><i/><i/></div>)}
    </div>
  </div>;
}
