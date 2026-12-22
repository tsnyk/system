import type { ReactNode } from 'react'

export default function AuthTemplate({ children }: { children: ReactNode }) {
  return <div className="flex w-full animate-page justify-center">{children}</div>
}
