import type { ReactNode } from 'react'

/** The lab's fixed anatomy: stage, transport and dock on the left; what to do and what is selected on the right. */
export default function Frame({ stage, transport, dock, side, below, short }: { short?: boolean; stage: ReactNode; transport: ReactNode; dock: ReactNode; side: ReactNode; below?: ReactNode }) {
  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)] lg:h-[calc(100dvh-6.0625rem)] lg:min-h-[43rem] lg:grid-cols-[minmax(0,1fr)_21.5rem]">
        <div className="order-2 flex min-h-0 min-w-0 flex-col lg:order-1">
          <div className="relative h-[24rem] lg:h-auto lg:min-h-0 lg:flex-1">{stage}</div>
          <div className="border-y bg-card">{transport}</div>
          <div className={`${short ? 'min-h-24' : 'h-[16.5rem]'} shrink-0 bg-card`}>{dock}</div>
        </div>
        {/* On a phone the two sections split up: mission, then stage, then settings. */}
        <aside className="max-lg:contents lg:order-2 lg:overflow-y-auto lg:overscroll-contain lg:border-l max-lg:[&>*:first-child]:order-1 max-lg:[&>*:first-child]:border-b max-lg:[&>*:last-child]:order-3" aria-label="Mission and settings">{side}</aside>
      </div>
      {below}
    </>
  )
}
