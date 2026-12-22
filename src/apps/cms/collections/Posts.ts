import type { CollectionBeforeDeleteHook, CollectionBeforeChangeHook, CollectionConfig } from 'payload'

import { isAdmin } from '@/apps/cms/access'
import { publishingFields, setPublishedAt } from '@/apps/cms/fields/publishing'
import { contentEditor } from '@/apps/cms/fields/richText'
import { seoField } from '@/apps/cms/fields/seo'
import { uniqueSlugField } from '@/apps/cms/fields/slug'
import { estimateReadingTime, lexicalToPlainText } from '@/apps/cms/lib/richtext'
import { gitBackupAfterChange, gitBackupAfterDelete } from '@/apps/cms/lib/git-backup-hooks'

/** Derive the search index text and reading time from the rich-text body. */
const deriveContentMetadata: CollectionBeforeChangeHook = ({ data }) => {
  if (data.content !== undefined) {
    const text = lexicalToPlainText(data.content)
    data.searchText = text.slice(0, 100_000)
    data.readingTime = estimateReadingTime(text)
  }
  return data
}

/** Translations belong to their post (before: the FK would null them first). */
const deleteTranslations: CollectionBeforeDeleteHook = async ({ id, req }) => {
  await req.payload.delete({
    collection: 'post-translations',
    where: { post: { equals: id } },
    req,
    overrideAccess: true,
  })
}

export const Posts: CollectionConfig = {
  slug: 'posts',
  labels: { singular: 'Post', plural: 'Posts' },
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
    defaultColumns: ['title', '_status', 'archived', 'featured', 'publishedAt', 'updatedAt'],
    listSearchableFields: ['title', 'slug', 'excerpt', 'searchText'],
    description: 'Blog posts and articles.',
    pagination: { defaultLimit: 25 },
  },
  defaultSort: '-updatedAt',
  versions: {
    maxPerDoc: 50,
    drafts: {
      autosave: { interval: 2000 },
      schedulePublish: true,
    },
  },
  hooks: {
    beforeChange: [deriveContentMetadata, setPublishedAt],
    afterChange: [gitBackupAfterChange],
    beforeDelete: [deleteTranslations],
    afterDelete: [gitBackupAfterDelete],
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      required: true,
      maxLength: 200,
    },
    uniqueSlugField('title'),
    {
      name: 'excerpt',
      type: 'textarea',
      maxLength: 500,
      admin: { description: 'Short summary shown in post listings.' },
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Content',
          fields: [
            { name: 'featuredImage', type: 'upload', relationTo: 'media' },
            { name: 'content', type: 'richText', editor: contentEditor },
          ],
        },
        {
          label: 'SEO',
          fields: [seoField],
        },
      ],
    },
    ...publishingFields,
    {
      name: 'featured',
      type: 'checkbox',
      defaultValue: false,
      index: true,
      admin: { position: 'sidebar', description: 'Returned by /-/cms/api/v1/posts/featured.' },
    },
    {
      name: 'author',
      type: 'relationship',
      relationTo: 'authors',
      admin: { position: 'sidebar' },
    },
    {
      name: 'categories',
      type: 'relationship',
      relationTo: 'categories',
      hasMany: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'tags',
      type: 'relationship',
      relationTo: 'tags',
      hasMany: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'readingTime',
      type: 'number',
      min: 0,
      admin: {
        position: 'sidebar',
        readOnly: true,
        description: 'Minutes, calculated automatically from the content.',
      },
    },
    {
      // Plain-text projection of `content` used for full-text search. Not shown in the UI.
      name: 'searchText',
      type: 'textarea',
      admin: { hidden: true },
    },
  ],
}
