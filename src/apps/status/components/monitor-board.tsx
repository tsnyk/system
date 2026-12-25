'use client'

import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DraggableAttributes,
  type UniqueIdentifier,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useEffect, useId, useOptimistic, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { GripVerticalIcon, PencilIcon, PlusIcon } from '@/components/icons'
import { PageSection } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

import { arrangeAction, deleteSectionAction } from '../actions'
import { groupsOf, moveGroup, moveMonitor, toArrangement, type Group } from '../arrange'
import type { Monitor, Section } from '../types'
import { CategoryDialog } from './category-dialog'
import { DeleteButton } from './delete-button'
import { MONITOR_ROW, MonitorSummary } from './monitor-list'
import { StatusBadge } from './status-badge'
import { useAct } from './use-act'

// Monitors and categories are dragged in one list of things, so their ids must differ.
const monitorKey = (id: number) => `monitor-${id}`
const groupKey = (id: number | null) => `group-${id ?? 0}`
const idIn = (key: UniqueIdentifier) => Number(String(key).split('-')[1])
const isGroup = (key: UniqueIdentifier) => String(key).startsWith('group-')

/** Where something that is dragged is now, as the monitors' order tells. */
const groupAt = (groups: Group[], key: UniqueIdentifier) =>
  groups.find((group) =>
    isGroup(key) ? groupKey(group.id) === key : group.monitorIds.includes(idIn(key)),
  )

/**
 * All monitors in their categories. Hold one and drag it to another place or category; categories
 * are dragged by their handle. With a keyboard: focus a handle, press space and use the arrow keys.
 */
export function MonitorBoard({ monitors, sections }: { monitors: Monitor[]; sections: Section[] }) {
  // Stays until the answer of the server is on the page, and goes back if it refuses.
  const [saved, setSaved] = useOptimistic(groupsOf(monitors, sections))
  /** the order while something is dragged */
  const [draft, setDraft] = useState<Group[] | null>(null)
  const [active, setActive] = useState<UniqueIdentifier | null>(null)
  const { act } = useAct()
  const groups = draft ?? saved
  const byId = new Map(monitors.map((monitor) => [monitor.id, monitor]))
  const nameOf = (key: UniqueIdentifier) =>
    (isGroup(key) ? groupAt(groups, key)?.name : byId.get(idIn(key))?.name) ?? 'No category'

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Held for a moment, so that the page can still be scrolled.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  // After a move to another category everything shifts: without a pause it would jump back at once.
  const justMoved = useRef(false)
  const lastOver = useRef<UniqueIdentifier | null>(null)
  useEffect(() => {
    const frame = requestAnimationFrame(() => (justMoved.current = false))
    return () => cancelAnimationFrame(frame)
  }, [draft])

  const collide: CollisionDetection = (args) => {
    if (justMoved.current && lastOver.current) return [{ id: lastOver.current }]
    const possible = args.droppableContainers.filter(({ id }) =>
      isGroup(args.active.id)
        ? isGroup(id) && id !== groupKey(null)
        : // One with monitors is reached through them.
          !isGroup(id) || groupAt(groups, id)?.monitorIds.length === 0,
    )
    const found = closestCenter({ ...args, droppableContainers: possible })
    lastOver.current = found[0]?.id ?? null
    return found
  }

  function onDragOver({ active, over }: DragOverEvent) {
    if (!over || isGroup(active.id)) return
    const from = groupAt(groups, active.id)
    const to = groupAt(groups, over.id)
    if (!from || !to || from.id === to.id) return
    const top = active.rect.current.translated?.top ?? 0
    const isBelow = top > over.rect.top + over.rect.height / 2
    const at = isGroup(over.id) ? 0 : to.monitorIds.indexOf(idIn(over.id)) + Number(isBelow)
    justMoved.current = true
    setDraft(moveMonitor(groups, idIn(active.id), to.id, at))
  }

  /** The click that ends a drag must not open the monitor. */
  const dragged = useRef(false)
  function stop() {
    setActive(null)
    setDraft(null)
    setTimeout(() => (dragged.current = false))
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    let next = groups
    if (over && isGroup(active.id)) next = moveGroup(groups, idIn(active.id), idIn(over.id))
    else if (over && !isGroup(over.id)) {
      const group = groupAt(groups, over.id)
      if (group) {
        next = moveMonitor(
          groups,
          idIn(active.id),
          group.id,
          group.monitorIds.indexOf(idIn(over.id)),
        )
      }
    }
    stop()
    const order = toArrangement(next)
    if (JSON.stringify(order) === JSON.stringify(toArrangement(saved))) return
    act(() => {
      setSaved(next)
      return arrangeAction(order)
    })
  }

  const hasCategories = groups.length > 1
  const loose = groups[0]
  const isMonitorHeld = active !== null && !isGroup(active)
  const held = active !== null && !isGroup(active) ? byId.get(idIn(active)) : undefined
  const rows = (group: Group) => (
    <Rows group={group} monitors={group.monitorIds.flatMap((id) => byId.get(id) ?? [])} />
  )

  return (
    <DndContext
      id={useId()}
      sensors={sensors}
      collisionDetection={collide}
      onDragStart={({ active }) => {
        dragged.current = true
        lastOver.current = null
        setActive(active.id)
        setDraft(saved)
      }}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={stop}
      accessibility={{
        screenReaderInstructions: {
          draggable:
            'Press space to pick it up, the arrow keys to move it, space again to put it down, or escape to cancel.',
        },
        announcements: {
          onDragStart: ({ active }) => `Picked up ${nameOf(active.id)}.`,
          onDragOver: ({ active, over }) =>
            over ? `${nameOf(active.id)} is at ${nameOf(over.id)}.` : undefined,
          onDragEnd: ({ active }) => `Put down ${nameOf(active.id)}.`,
          onDragCancel: ({ active }) => `${nameOf(active.id)} is back where it was.`,
        },
      }}
    >
      <div
        className="grid min-w-0 gap-6"
        onClickCapture={(event) => {
          if (!dragged.current) return
          event.preventDefault()
          event.stopPropagation()
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-muted-foreground">Hold a monitor and drag it to rearrange.</p>
          <CategoryDialog
            trigger={
              <Button variant="outline">
                <PlusIcon /> Add category
              </Button>
            }
          />
        </div>
        {loose.monitorIds.length > 0 && (
          <PageSection title={hasCategories ? 'No category' : undefined}>{rows(loose)}</PageSection>
        )}
        <SortableContext
          items={groups.slice(1).map(({ id }) => groupKey(id))}
          strategy={verticalListSortingStrategy}
        >
          {groups.slice(1).map((group) => (
            <Category key={group.id} section={{ id: group.id!, name: group.name! }}>
              {rows(group)}
            </Category>
          ))}
        </SortableContext>
        {/* At the end, so that nothing moves away under the finger. */}
        {isMonitorHeld && hasCategories && loose.monitorIds.length === 0 && (
          <PageSection title="No category">{rows(loose)}</PageSection>
        )}
      </div>
      {active !== null &&
        createPortal(
          <DragOverlay>
            <div className="flex cursor-grabbing items-center gap-3 rounded-2xl bg-popover p-4 font-medium text-popover-foreground shadow-lg ring-1 ring-foreground/10">
              <GripVerticalIcon className="size-5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 truncate">{nameOf(active)}</span>
              {held && <StatusBadge status={held.status} />}
            </div>
          </DragOverlay>,
          document.body,
        )}
    </DndContext>
  )
}

function Rows({ group, monitors }: { group: Group; monitors: Monitor[] }) {
  // A category is a place of its own already; those without one need a place to drop on.
  const isLoose = group.id === null
  const { setNodeRef } = useDroppable({ id: groupKey(null), disabled: !isLoose })
  return (
    <SortableContext
      items={monitors.map(({ id }) => monitorKey(id))}
      strategy={verticalListSortingStrategy}
    >
      <div ref={isLoose ? setNodeRef : undefined}>
        {monitors.length === 0 ? (
          <p className="rounded-2xl border border-dashed p-5 text-center text-muted-foreground">
            Drag a monitor here.
          </p>
        ) : (
          <Card className="gap-0 py-0">
            <ul className="divide-y">
              {monitors.map((monitor) => (
                <MonitorRow key={monitor.id} monitor={monitor} />
              ))}
            </ul>
          </Card>
        )}
      </div>
    </SortableContext>
  )
}

function MonitorRow({ monitor }: { monitor: Monitor }) {
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: monitorKey(monitor.id) })
  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition: transition,
      }}
      className={cn(
        MONITOR_ROW,
        // Holding a link on a phone would otherwise select text or open its menu.
        'flex items-center gap-2 pl-2 select-none [-webkit-touch-callout:none] md:pl-3',
        isDragging && 'opacity-40',
      )}
      {...listeners}
    >
      <Handle
        label={`Move ${monitor.name}`}
        handleRef={setActivatorNodeRef}
        attributes={attributes}
      />
      <div className="min-w-0 flex-1">
        <MonitorSummary monitor={monitor} />
      </div>
    </li>
  )
}

function Category({ section, children }: { section: Section; children: ReactNode }) {
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: groupKey(section.id) })
  return (
    <PageSection
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition: transition,
      }}
      className={cn(isDragging && 'opacity-40')}
      title={
        <span className="flex items-center gap-1 select-none" {...listeners}>
          <Handle
            label={`Move the category ${section.name}`}
            handleRef={setActivatorNodeRef}
            attributes={attributes}
          />
          <span className="min-w-0 wrap-anywhere">{section.name}</span>
        </span>
      }
      actions={
        <>
          <CategoryDialog
            section={section}
            trigger={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Rename ${section.name}`}
                title="Rename"
              >
                <PencilIcon />
              </Button>
            }
          />
          <DeleteButton
            iconLabel={`Delete the category ${section.name}`}
            title="Delete this category?"
            description={`“${section.name}” is removed. Its monitors stay, without a category.`}
            done="Category deleted."
            onDelete={() => deleteSectionAction(section.id)}
          />
        </>
      }
    >
      {children}
    </PageSection>
  )
}

function Handle({
  label,
  handleRef,
  attributes,
}: {
  label: string
  handleRef: (element: HTMLElement | null) => void
  attributes: DraggableAttributes
}) {
  return (
    <Button
      ref={handleRef}
      variant="ghost"
      size="icon-sm"
      className="relative z-1 shrink-0 cursor-grab text-muted-foreground active:cursor-grabbing"
      {...attributes}
      aria-label={label}
    >
      <GripVerticalIcon />
    </Button>
  )
}
