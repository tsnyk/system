import {
  FileTextIcon,
  FolderTreeIcon,
  GitBranchIcon,
  ImagesIcon,
  ImageUpIcon,
  LayoutDashboardIcon,
  NotebookTextIcon,
  PaletteIcon,
  PenSquareIcon,
  PlusIcon,
  SparklesIcon,
  TagIcon,
  UserRoundPenIcon,
} from '@/components/icons'
import type { AppNav } from '@/components/shell/nav'

export const CMS_NAV: AppNav = {
  create: [
    { title: 'New post', href: '/-/cms/posts/new', icon: PenSquareIcon },
    { title: 'New page', href: '/-/cms/pages/new', icon: PlusIcon },
    { title: 'Upload media', href: '/-/cms/media?upload=1', icon: ImageUpIcon },
  ],
  groups: [
    {
      label: 'Overview',
      items: [{ title: 'Dashboard', href: '/-/cms', icon: LayoutDashboardIcon, exact: true }],
    },
    {
      label: 'Content',
      items: [
        { title: 'Posts', href: '/-/cms/posts', icon: NotebookTextIcon },
        { title: 'Pages', href: '/-/cms/pages', icon: FileTextIcon },
        { title: 'Media', href: '/-/cms/media', icon: ImagesIcon },
      ],
    },
    {
      label: 'Organize',
      items: [
        { title: 'Categories', href: '/-/cms/categories', icon: FolderTreeIcon },
        { title: 'Tags', href: '/-/cms/tags', icon: TagIcon },
        { title: 'Authors', href: '/-/cms/authors', icon: UserRoundPenIcon },
      ],
    },
    {
      label: 'Settings',
      items: [
        { title: 'Customization', href: '/-/cms/customization', icon: PaletteIcon },
        { title: 'Git', href: '/-/cms/git', icon: GitBranchIcon },
        { title: 'AI', href: '/-/cms/ai', icon: SparklesIcon },
      ],
    },
  ],
}
