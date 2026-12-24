'use client'

import { createContext, useContext, type ReactNode } from 'react'

import { DEFAULT_VIEW, type ImmichView } from '../../view'

const ViewContext = createContext<ImmichView>(DEFAULT_VIEW)

export function ImmichViewProvider({ view, children }: { view: ImmichView; children: ReactNode }) {
  return <ViewContext.Provider value={view}>{children}</ViewContext.Provider>
}

/** The timeline view chosen on the Settings page. */
export function useImmichView(): ImmichView {
  return useContext(ViewContext)
}
