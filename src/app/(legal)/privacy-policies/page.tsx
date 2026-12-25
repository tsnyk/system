import type { Metadata } from 'next'

import { LegalArticle } from '@/legal/article'

export const metadata: Metadata = { title: 'Privacy policy' }

export default function PrivacyPage() {
  return (
    <LegalArticle
      title="Privacy policy"
      intro="This private system stores what it needs to work and nothing for advertising. It has no analytics and no tracking, and no data is sold."
      sections={[
        {
          title: 'What is stored here',
          body: (
            <ul>
              <li>
                <strong>Account:</strong> your Clerk user ID, name and email address, to know who is
                signed in and who wrote something.
              </li>
              <li>
                <strong>Your content:</strong> posts, pages, images, books and anything else you add.
              </li>
              <li>
                <strong>Items:</strong> photos of your collection and purchase details such as store,
                price, date and order number. Location data is removed from photos when they are
                uploaded.
              </li>
              <li>
                <strong>Finance:</strong> transactions from the bank statements you upload or enter
                yourself, your categories, and the last four digits of an account number. Statements
                are read on this server; the file and its password are not kept, and nothing is sent
                to other services. Payment slips are read here too; their pictures are kept.
              </li>
              <li>
                <strong>Keys you enter:</strong> credentials for Git and AI services, encrypted.
              </li>
              <li>
                <strong>Lookups:</strong> searched ISBNs and barcodes, and what was found, for up to
                14 days.
              </li>
              <li>
                <strong>State of this machine:</strong> Infrastructure reads its hardware, disks,
                containers and services when you look at it. It keeps the last hour in memory only and
                sends nothing to other services.
              </li>
              <li>
                <strong>Technical logs:</strong> requests to the API and errors, to find problems.
                IP addresses are also used for a short time to limit repeated requests.
              </li>
            </ul>
          ),
        },
        {
          title: 'In your browser',
          body: (
            <ul>
              <li>Clerk’s cookies, which keep you signed in.</li>
              <li>A cookie that remembers whether the sidebar is open.</li>
              <li>Your light or dark theme, in the browser’s own storage.</li>
              <li>
                The camera, only while you scan a barcode. The picture is read on your device and is
                neither sent nor saved.
              </li>
            </ul>
          ),
        },
        {
          title: 'What other services receive',
          body: (
            <ul>
              <li>
                <strong>Clerk</strong> handles sign-in and holds the account: email address, sign-in
                methods, sessions and devices.
              </li>
              <li>
                <strong>Cloudflare</strong> carries the traffic between you and this server.
              </li>
              <li>
                <strong>Bookshops and libraries</strong> (SE-ED, Phoenix Next, Naiin, Open Library, for
                books in other languages also a shop or library of that country, and if turned on
                Google Books and Crossref; all are listed in the credits) receive the ISBN,
                title or link you search for. The request comes from this server.
              </li>
              <li>
                <strong>Shops for items</strong> (animate Bangkok, animate.shop and the barcode
                database UPCitemdb) receive the barcode or link you look up. The request comes from
                this server, which also copies the product photo from animate Bangkok.
              </li>
              <li>
                <strong>Image hosts:</strong> book covers load straight from those sites, so they see
                your IP address and browser.
              </li>
              <li>
                <strong>Google Gemini</strong> receives a text when it is translated with AI in the
                CMS, and the details of a book (title, people, description, tags) when AI looks for its
                tags.
              </li>
              <li>
                <strong>Git hosts</strong> chosen by the owner receive backups of the CMS content.
              </li>
            </ul>
          ),
        },
        {
          title: 'How long it is kept',
          body: (
            <p>
              Content stays until it is deleted. Daily backups are kept for 14 days unless the owner
              sets another time, so deleted content disappears from them later. Copies in Git backups
              stay until they are removed there. Logs are overwritten as new ones arrive.
            </p>
          ),
        },
        {
          title: 'How it is protected',
          body: (
            <p>
              Connections are encrypted. Pages need a sign-in from a fixed list of people, and the API
              needs a key. The exceptions are these information pages, the public page, and content and
              images that are published for a website. The public page shows how this machine is doing
              and how many posts, books and items there are, but not which ones.
            </p>
          ),
        },
        {
          title: 'Your choices',
          body: (
            <p>
              You can ask the owner to show, correct, export or delete what is stored about you, using
              the contact through which you got access or this link. Depending on where you live, the
              law may give you more rights.
            </p>
          ),
        },
      ]}
    />
  )
}
