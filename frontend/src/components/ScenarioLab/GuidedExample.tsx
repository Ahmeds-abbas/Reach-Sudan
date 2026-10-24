import type { ScenarioLabController } from '../../hooks/useScenarioLab'

export function GuidedExample({ lab, pending }: { lab: ScenarioLabController; pending: boolean }) {
  if (lab.guideStep === null || !lab.demoConfig) return null
  const steps = lab.demoConfig.steps
  const current = steps[lab.guideStep]
  if (!current) return null
  return <aside className="guided-example" aria-label="Guided live example">
    <div className="guided-top"><span className="eyebrow">JUDGING DEMO / BACKEND-PROVIDED REQUESTS</span><button onClick={() => lab.setGuideStep(null)} className="text-button">Close guide</button></div>
    <ol>{steps.map((step, index) => <li key={step.step} aria-current={index === lab.guideStep ? 'step' : undefined}><button onClick={() => lab.setGuideStep(index)}>{step.step}. {step.title}</button></li>)}</ol>
    <h3>{current.title}</h3><p>{current.endpoint}. Each action uses the exact request provided by /api/demo. Parsed proposals still require interpretation and confirmation.</p>
    <button className="primary-button" disabled={pending || lab.analysisPending} onClick={() => lab.runDemoStep(current)}>{current.endpoint.includes('parse-scenario') ? 'Load demo description for review' : 'Run this demo step'}</button>
    <button className="outline-button" disabled={lab.guideStep === steps.length - 1} onClick={() => lab.setGuideStep(lab.guideStep! + 1)}>Next step →</button>
    <details><summary>Live-computed judging highlights (baseline demo, not the current draft)</summary><dl>{Object.entries(lab.demoConfig.computed_highlights).filter(([, value]) => typeof value !== 'object').map(([key, value]) => <div key={key}><dt>{key.replaceAll('_', ' ')}</dt><dd>{String(value)}</dd></div>)}</dl></details>
    <p className="lab-note">{lab.demoConfig.note} Historical displacement context and simulated logistics; modelled food gaps, not measured deliveries or mortality.</p>
  </aside>
}
