import { useCallback, useEffect, useState } from "react"

export function useResource(loader, dependencies = []) {
  const [state, setState] = useState({ loading: true, error: "", data: null })
  const load = useCallback(async () => {
    setState((current) => ({ ...current, loading: true, error: "" }))
    try {
      setState({ loading: false, error: "", data: await loader() })
    } catch (error) {
      setState({ loading: false, error: error.message, data: null })
    }
  }, dependencies)
  useEffect(() => {
    load()
  }, [load])
  return {
    ...state,
    retry: load,
    setData: (data) => setState((current) => ({ ...current, data })),
  }
}
