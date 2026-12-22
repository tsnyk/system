import type { CollectionBeforeChangeHook, CollectionConfig } from 'payload'
import { APIError } from 'payload'

import { isAdmin } from '@/apps/cms/access'
import { contentEditor } from '@/apps/cms/fields/richText'
import { gitBackupAfterChange, gitBackupAfterDelete } from '@/apps/cms/lib/git-backup-hooks'

/** One translation per (post, locale). */
const enforceUnique: CollectionBeforeChangeHook = async ({ data, originalDoc, req, operation }) => {
  const post = data.post ?? originalDoc?.post
  const locale = data.locale ?? originalDoc?.locale
  const postId = typeof post === 'object' && post ? post.id : post
  const { docs } = await req.payload.find({
    collection: 'post-translations',
    where: { and: [{ post: { equals: postId } }, { locale: { equals: locale } }] },
    depth: 0,
    limit: 1,
    req,
    overrideAccess: true,
  })
  const clash = docs[0]
  if (clash && (operation === 'create' || clash.id !== originalDoc?.id)) {
    throw new APIError(`This post already has a "${locale}" translation.`, 400, undefined, true)
  }
  return data
}

/**
 * Translated versions of a post. The post itself is the source language
 * (AI settings → source language); each row here overlays title, excerpt,
 * content and SEO text for one other language. The Content API serves them
 * with `?locale=xx`.
 */
export const PostTranslations: CollectionConfig = {
  slug: 'post-translations',
  labels: { singular: 'Post translation', plural: 'Post translations' },
  access: { read: isAdmin, create: isAdmin, update: isAdmin, delete: isAdmin },
  admin: { useAsTitle: 'title' },
  hooks: {
    beforeChange: [enforceUnique],
    afterChange: [gitBackupAfterChange],
    afterDelete: [gitBackupAfterDelete],
  },
  fields: [
    { name: 'post', type: 'relationship', relationTo: 'posts', required: true, index: true },
    { name: 'locale', type: 'text', required: true, index: true, maxLength: 20 },
    { name: 'title', type: 'text', required: true, maxLength: 300 },
    { name: 'excerpt', type: 'textarea', maxLength: 1000 },
    { name: 'content', type: 'richText', editor: contentEditor },
    { name: 'metaTitle', type: 'text', maxLength: 300 },
    { name: 'metaDescription', type: 'textarea', maxLength: 1000 },
    {
      name: 'source',
      type: 'select',
      options: ['ai', 'manual'],
      defaultValue: 'manual',
    },
    { name: 'model', type: 'text' },
    /** Post `updatedAt` this translation was made from, to flag outdated ones. */
    { name: 'sourceUpdatedAt', type: 'date' },
  ],
}
