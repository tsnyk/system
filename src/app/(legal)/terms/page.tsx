import type { Metadata } from 'next'
import Link from 'next/link'

import { LegalArticle } from '@/legal/article'

export const metadata: Metadata = { title: 'Terms and conditions' }

export default function TermsPage() {
  return (
    <LegalArticle
      title="Terms and conditions"
      intro="This is a private system that one person runs for their own use. By using it, you agree to these terms."
      sections={[
        {
          title: 'Who may use it',
          body: (
            <p>
              Only the owner and people the owner has given access. An account
              alone gives no access. Do not share your sign-in or an API key, and do not try to get into parts you were not given
              access to.
            </p>
          ),
        },
        {
          title: 'What you may do',
          body: (
            <ul>
              <li>Use it only for lawful purposes.</li>
              <li>Do not disturb it, overload it or test its security without the owner’s permission.</li>
              <li>Add only content you have the right to use.</li>
            </ul>
          ),
        },
        {
          title: 'Content',
          body: (
            <p>
              What you add stays yours. Book details and covers come from bookshops and libraries and
              belong to their owners. They are shown only to keep track of a personal collection, and
              can be wrong or incomplete.
            </p>
          ),
        },
        {
          title: 'Other services',
          body: (
            <p>
              Some features use services run by others, which have their own terms. The{' '}
              <Link href="/privacy-policies" className="underline underline-offset-4">
                privacy policy
              </Link>{' '}
              says which ones and what they receive.
            </p>
          ),
        },
        {
          title: 'No guarantees',
          body: (
            <p>
              The system is provided as it is. It can change, be unavailable or lose data at any time.
              As far as the law allows, the owner is not liable for damage that comes from using it.
            </p>
          ),
        },
        {
          title: 'Ending access and changes',
          body: (
            <p>
              The owner can end anyone’s access at any time. These terms can change; the date at the
              top shows when they last did.
            </p>
          ),
        },
        {
          title: 'Contact',
          body: <p>Ask the owner, using the contact through which you got access or this link.</p>,
        },
      ]}
    />
  )
}
