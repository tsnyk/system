import type { Metadata } from 'next'

import { BookEditor } from '@/apps/books/components/book-editor'
import { getBookOr404 } from '@/apps/books/get-book'
import { booksRepo, listProviders } from '@/apps/books/service'
import { CrumbLabel } from '@/components/shell/crumbs'
import { PageContainer, PageHeader } from '@/components/shell/page'

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const book = await getBookOr404((await params).id)
  return { title: `Edit ${book.title}` }
}

export default async function EditBookPage({ params }: Props) {
  const book = await getBookOr404((await params).id)
  const [providers, options] = await Promise.all([listProviders(), booksRepo.facets()])
  return (
    <PageContainer className="max-w-[688px]">
      <CrumbLabel href={`/-/books/${book.id}`} label={book.title} />
      <PageHeader title="Edit book" description={book.title} />
      <BookEditor book={book} providers={providers} options={options} />
    </PageContainer>
  )
}
