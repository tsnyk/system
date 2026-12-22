import type { CollectionConfig } from 'payload'

import { isAdmin } from '@/apps/cms/access'
import { publishingFields, setPublishedAt } from '@/apps/cms/fields/publishing'
import { contentEditor } from '@/apps/cms/fields/richText'
import { seoField } from '@/apps/cms/fields/seo'
import { uniqueSlugField } from '@/apps/cms/fields/slug'
import { gitBackupAfterChange, gitBackupAfterDelete } from '@/apps/cms/lib/git-backup-hooks'

/** Static pages such as About, Projects, Privacy Policy. Same workflow as posts. */
export const Pages: CollectionConfig = {
  slug: 'pages',
  labels: { singular: 'Page', plural: 'Pages' },
  access: {
    read: isAdmin,
    readVersions: isAdmin,
    create: isAdmin,
    update: isAdmin,
    delete: isAdmin,
  },
  admin: {
    useAsTitle: 'title',
    group: 'Content',
    defaultColumns: ['title', 'slug', '_status', 'archived', 'updatedAt'],
    listSearchableFields: ['title', 'slug'],
    description: 'Standalone pages such as About, Projects and Privacy Policy.',
  },
  defaultSort: 'title',
  versions: {
    maxPerDoc: 50,
    drafts: {
      autosave: { interval: 2000 },
      schedulePublish: true,
    },
  },
  hooks: {
    beforeChange: [setPublishedAt],
    afterChange: [gitBackupAfterChange],
    afterDelete: [gitBackupAfterDelete],
  },
  fields: [
    { name: 'title', type: 'text', required: true, maxLength: 200 },
    uniqueSlugField('title'),
    {
      name: 'summary',
      type: 'textarea',
      maxLength: 500,
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Content',
          fields: [
            { name: 'heroImage', type: 'upload', relationTo: 'media' },
            { name: 'content', type: 'richText', editor: contentEditor },
          ],
        },
        { label: 'SEO', fields: [seoField] },
      ],
    },
    ...publishingFields,
  ],
}
