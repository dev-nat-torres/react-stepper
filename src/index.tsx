'use client'

import {
  createContext,
  type ReactElement,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react'

// This package owns ONE thing: step navigation. It has no idea what's inside
// your steps — use it with react-hook-form, plain state, or nothing at all.
// The form state lives wherever you want it; the stepper just moves forward,
// backward, or jumps to a specific step.

export type StepperConfig = {
  id: string
  component: ReactElement
}

export type Stepper = {
  steps: StepperConfig[]
  currentStep: StepperConfig
  isLast: boolean
  isFirst: boolean
  nextStep: () => void
  prevStep: () => void
  goTo: (id: string) => void
  progress: { value: number; total: number }
}

// The context is split into two halves so consumers subscribe to only what
// they need:
//  - State context changes on every step transition.
//  - Actions context is created once and never changes, so a component that
//    only calls `goTo`/`nextStep` never re-renders when the step changes.
type StepperState = {
  currentStep: StepperConfig
  isLast: boolean
  isFirst: boolean
  progress: { value: number; total: number }
}

type StepperActions = {
  steps: StepperConfig[]
  nextStep: () => void
  prevStep: () => void
  goTo: (id: string) => void
}

export function createStepper(config: StepperConfig[]) {
  // Call this at MODULE top level, once per flow (e.g. `const checkoutStepper = createStepper(...)`).
  // Every call builds brand-new contexts + provider components, so calling it
  // inside a component would recreate the whole stepper tree (and reset all
  // its state) on every render. Keep it outside components.
  if (config.length === 0) {
    throw new Error('Stepper config must at least have 1 step')
  }

  // Build an id -> index lookup once so `goTo` is O(1) instead of scanning
  // the whole array on every jump.
  const idToIndex = new Map(config.map((step, index) => [step.id, index]))

  // Each createStepper() call gets its own contexts, which is exactly what we
  // want: multiple steppers on one page (checkout, profile setup, wizard...)
  // each get isolated state instead of sharing one global context.
  const StateContext = createContext<StepperState | undefined>(undefined)
  const ActionsContext = createContext<StepperActions | undefined>(undefined)

  // Nice-to-have for React DevTools (shown under "Providers").
  StateContext.displayName = 'StepperStateContext'
  ActionsContext.displayName = 'StepperActionsContext'

  // Invariant helper: the index is always clamped and the config is validated
  // non-empty, so this can't actually fail — it just lets us avoid a non-null
  // assertion and would fail loudly if the invariant is ever broken.
  function getStepAt(index: number): StepperConfig {
    const step = config[index]
    if (step === undefined) {
      throw new Error(`Stepper step at index ${index} does not exist`)
    }
    return step
  }

  function StepperScopeProvider({ children }: { children: ReactNode }) {
    // `currentIndex` is the single source of truth for position. Everything
    // else (current step, booleans, progress) is derived from it.
    const [currentIndex, setCurrentIndex] = useState(0)

    const isLast = currentIndex === config.length - 1
    const isFirst = currentIndex === 0

    // Clamping happens inside the functional updater, so these callbacks never
    // need to read the current index. That keeps them referentially stable for
    // the whole life of the provider (no re-creation when isFirst/isLast flip),
    // and double-clicks can't push the index out of bounds.
    const nextStep = useCallback(() => {
      setCurrentIndex((prev) => Math.min(prev + 1, config.length - 1))
    }, [])

    const prevStep = useCallback(() => {
      setCurrentIndex((prev) => Math.max(prev - 1, 0))
    }, [])

    // `config` and `idToIndex` are captured once and never change, so this is
    // stable for the lifetime of the stepper. `goTo` is how the step circle
    // indicators (or any UI) jump straight to a specific step by id.
    const goTo = useCallback((id: string) => {
      const index = idToIndex.get(id)

      if (index === undefined) {
        // A wrong id is almost certainly a bug in the config, so fail loudly
        // rather than silently doing nothing.
        throw new Error('Step ID not found')
      }

      setCurrentIndex(index)
    }, [])

    const state: StepperState = {
      currentStep: getStepAt(currentIndex),
      isLast,
      isFirst,
      // Note: `progress.value` is 1-based (step 1 of 4), so it's display-ready
      // for "Step 2 of 4" or a percentage bar. `currentIndex` stays 0-based.
      progress: {
        value: currentIndex + 1,
        total: config.length,
      },
    }

    // nextStep/prevStep/goTo are all stable, so this object is created exactly
    // once. Consumers of ActionsContext never re-render on step changes.
    const actions = useMemo<StepperActions>(
      () => ({ steps: config, nextStep, prevStep, goTo }),
      [nextStep, prevStep, goTo],
    )

    return (
      <ActionsContext.Provider value={actions}>
        <StateContext.Provider value={state}>{children}</StateContext.Provider>
      </ActionsContext.Provider>
    )
  }

  // Throwing instead of returning `undefined` turns the classic
  // "cannot read 'nextStep' of undefined" crash into a clear message.
  function useStepperActions() {
    const actions = useContext(ActionsContext)

    if (actions === undefined) {
      throw new Error(
        'useStepperActions must be used within a StepperScopeProvider',
      )
    }

    return actions
  }

  function useStepperState() {
    const state = useContext(StateContext)

    if (state === undefined) {
      throw new Error(
        'useStepperState must be used within a StepperScopeProvider',
      )
    }

    return state
  }

  // Combined view that matches the original single-hook API. The returned
  // object identity changes on every step, so prefer useStepperActions() /
  // useStepperState() when a component only needs one of the two halves.
  function useStepper(): Stepper {
    const actions = useStepperActions()
    const state = useStepperState()

    return { ...actions, ...state }
  }

  return {
    useStepper,
    useStepperActions,
    useStepperState,
    StepperScopeProvider,
  }
}
