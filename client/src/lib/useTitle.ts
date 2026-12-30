import { useEffect } from 'react';

/** Gives each page its own title, so tabs, history and bookmarks can be told apart. */
export function useTitle(title: string | undefined) {
  useEffect(() => {
    if (title) document.title = `${title} | Auction Ledger`;
  }, [title]);
}
