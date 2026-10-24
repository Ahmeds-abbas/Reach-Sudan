import type { ScenarioLabController } from '../../hooks/useScenarioLab'

const steps = [
  { title: 'Load Tawila', text: 'The example starts with a 24-hour delay and unchanged Tawila resources. Wait for the real backend results, then save them as Scenario A.', href: '#scenario-comparison' },
  { title: 'Explore delay', text: 'Move the existing response-delay slider or click the delay curve. The backend recalculates community conditions.', href: '#response-delay' },
  { title: 'Optimize', text: 'Use Optimize Aid Allocation below the map controls. Python solves the allocation problem; Gemini does not calculate it.', href: '#policy-title' },
  { title: 'Compare', text: 'Review strategy results. Capture the adjusted result as B to compare it with your saved A.', href: '#scenario-comparison' },
  { title: 'Interventions', text: 'See which interventions the model will compare. Ranking awaits the Phase 2 endpoint; unavailable impact values stay blank.', href: '#interventions' },
  { title: 'Understand', text: 'Request an explanation and run the uncertainty evaluation. Both use backend data; explanations may be a deterministic fallback.', href: '#uncertainty' },
]

export function GuidedExample({ lab, pending }: { lab: ScenarioLabController; pending: boolean }) {
  if (lab.guideStep === null) return null
  const current = steps[lab.guideStep]
  return <aside className="guided-example" aria-label="Guided live example"><div className="guided-top"><span className="eyebrow">EXPLORE AN EXAMPLE / LIVE BACKEND</span><button onClick={() => lab.setGuideStep(null)} className="text-button">Close guide</button></div>
    <ol>{steps.map((step, index) => <li key={step.title} aria-current={index === lab.guideStep ? 'step' : undefined}><button onClick={() => lab.setGuideStep(index)}>{index + 1}. {step.title}</button></li>)}</ol>
    <h3>{current.title}</h3><p>{current.text}</p><div className="lab-actions"><a className="outline-button" href={current.href}>Go to this step ↓</a>{lab.guideStep === 0 && <button className="outline-button" disabled={!lab.usable || pending} onClick={lab.saveA}>Save this example as A</button>}<button className="outline-button" disabled={lab.guideStep === steps.length - 1} onClick={() => lab.setGuideStep(Math.min(steps.length - 1, lab.guideStep! + 1))}>Next step →</button></div>
    <p className="lab-note">This is a guide, not a scripted playback. Requests, loading and unavailable features remain visible; no fictional results are substituted.</p>
  </aside>
}
