import type { Metadata } from 'next'

import { ImmichPage } from '@/apps/immich/components/page'
import { Rows } from '@/apps/immich/components/panel'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { TemplateRow, WorkflowRow } from '@/apps/immich/components/workflows'
import { IMMICH_PATH } from '@/apps/immich/href'
import {
  getStepTitles,
  getTemplates,
  getWorkflows,
  templateFields,
  type Step,
} from '@/apps/immich/server/workflows'
import { requireSession } from '@/auth/session'
import { CrumbTrail } from '@/components/shell/crumbs'
import { PageSection } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Rules' }

export default async function ImmichWorkflowsPage() {
  await requireSession()
  return (
    <ImmichPage title="Rules" description="What Immich does with new photos by itself.">
      <CrumbTrail crumbs={[{ label: 'Rules', href: `${IMMICH_PATH}/utilities/workflows` }]} />
      <Workflows />
    </ImmichPage>
  )
}

async function Workflows() {
  const [workflows, templates, titles] = await Promise.all([
    getWorkflows(),
    getTemplates(),
    getStepTitles(),
  ])
  if (!workflows.ok) {
    return (
      <ImmichProblem error={workflows.error} retryHref={`${IMMICH_PATH}/utilities/workflows`} />
    )
  }
  const names = (steps: Step[]) =>
    steps.map(({ method }) => titles[method] ?? method.split('#').at(-1)).join(' → ')
  return (
    <>
      <PageSection title="Your rules">
        {workflows.data.length === 0 ? (
          <p className="text-muted-foreground">None yet. Start with one of the examples below.</p>
        ) : (
          <Rows>
            {workflows.data.map(({ id, name, enabled, steps }) => (
              <WorkflowRow
                key={id}
                workflow={{ id, name: name || 'Without a name', enabled }}
                steps={names(steps)}
              />
            ))}
          </Rows>
        )}
      </PageSection>
      {templates.ok && templates.data.length > 0 && (
        <PageSection
          title="Examples"
          description="Choose one and fill in your own words. Other rules can be built in Immich itself."
        >
          <Rows>
            {templates.data.map((template) => (
              <TemplateRow
                key={template.key}
                template={{
                  key: template.key,
                  title: template.title,
                  description: template.description,
                  steps: names(template.steps),
                  fields: templateFields(template.steps),
                }}
              />
            ))}
          </Rows>
        </PageSection>
      )}
    </>
  )
}
