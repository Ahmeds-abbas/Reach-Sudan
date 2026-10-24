import { mockScenarios } from './data/mockScenarios'

function App() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 text-slate-100">
      <section className="max-w-2xl text-center">
        <p className="mb-3 text-sm font-semibold uppercase tracking-[0.25em] text-cyan-400">
          OxHack 2026
        </p>
        <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">
          The Cost of Waiting
        </h1>
        <p className="mt-6 text-lg leading-8 text-slate-300">
          Project foundation ready. {mockScenarios.length} sample scenarios are
          available for frontend development.
        </p>
      </section>
    </main>
  )
}

export default App
