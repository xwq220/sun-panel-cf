/**
 * Parses standard Chrome / Edge / Firefox exported Netscape Bookmark HTML files
 * into Sun-Panel CF groups & navigation cards directly in the browser.
 */

export interface ParsedBookmarkPayload {
  groups: Array<{ title: string; icon: string; sort: number }>
  items: Array<{
    title: string
    url: string
    description: string
    openMethod: number
    backgroundColor: string
    groupTitle: string
    icon: { itemType: number; src: string; text: string; backgroundColor: string }
  }>
}

const ACCENT_PALETTE = ['#38bdf8', '#f97316', '#10b981', '#6366f1', '#ec4899', '#eab308', '#14b8a6']

export function parseBrowserBookmarksHtml(html: string): ParsedBookmarkPayload {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const groupSet = new Map<string, number>()
  const groups: ParsedBookmarkPayload['groups'] = []
  const items: ParsedBookmarkPayload['items'] = []

  function ensureGroup(name: string): string {
    const clean = name.trim() || '导入书签'
    if (!groupSet.has(clean)) {
      groupSet.set(clean, groups.length + 1)
      groups.push({ title: clean, icon: 'Bookmark', sort: groups.length + 1 })
    }
    return clean
  }

  function walkDl(dl: Element, currentFolder: string) {
    const children = Array.from(dl.children)
    for (let i = 0; i < children.length; i += 1) {
      const node = children[i]
      if (node.tagName === 'DT') {
        const heading = node.querySelector(':scope > H3')
        const anchor = node.querySelector(':scope > A')
        const nestedDl = node.querySelector(':scope > DL')

        if (heading) {
          const folderName = heading.textContent?.trim() || currentFolder
          const targetDl = nestedDl || (children[i + 1]?.tagName === 'DL' ? children[i + 1] : null)
          if (targetDl) {
            walkDl(targetDl, folderName)
          }
        } else if (anchor) {
          const href = anchor.getAttribute('HREF') || anchor.getAttribute('href') || ''
          if (!/^https?:\/\//i.test(href)) continue
          const title = anchor.textContent?.trim() || href
          const groupTitle = ensureGroup(currentFolder)
          const color = ACCENT_PALETTE[items.length % ACCENT_PALETTE.length]
          let favicon = ''
          try {
            const host = new URL(href).hostname
            favicon = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`
          } catch {
            favicon = ''
          }
          items.push({
            title: title.slice(0, 60),
            url: href,
            description: '',
            openMethod: 2,
            backgroundColor: color,
            groupTitle,
            icon: {
              itemType: favicon ? 2 : 1,
              src: favicon,
              text: title.slice(0, 2).toUpperCase(),
              backgroundColor: color,
            },
          })
        }
      } else if (node.tagName === 'DL') {
        walkDl(node, currentFolder)
      }
    }
  }

  const rootDl = doc.querySelector('DL')
  if (rootDl) {
    walkDl(rootDl, '导入书签')
  }

  return { groups, items }
}
