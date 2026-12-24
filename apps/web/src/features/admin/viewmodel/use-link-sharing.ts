'use client';

import { useState } from 'react';

import type { NewLink } from '@/features/people/model/new-links';

import { CsvFile } from '../model/csv-file';

/** Copying links and downloading all of them. */
export function useLinkSharing() {
  const [copied, setCopied] = useState<string>();

  const [refused, setRefused] = useState<string>();

  const write = async (url: string) => {
    setRefused(undefined);
    try {
      // Also throws where the browser has no clipboard to offer at all.
      await navigator.clipboard.writeText(url);
      setCopied(url);
    } catch {
      setCopied(undefined);
      setRefused(url);
    }
  };

  return {
    /** The link last copied. */
    copied,
    /** The link the browser last refused to copy: it is still on the screen to copy by hand. */
    refused,
    copy: (url: string) => {
      void write(url);
    },
    download: (header: readonly string[], links: readonly NewLink[]) => {
      const file = new CsvFile(
        header,
        links.map(({ name, email, url, expiresAt }) => [name, email, url, expiresAt]),
      );
      const address = URL.createObjectURL(new Blob([file.text], { type: 'text/csv;charset=utf-8' }));
      const anchor = document.createElement('a');
      anchor.href = address;
      anchor.download = 'courseflow-links.csv';
      anchor.click();
      URL.revokeObjectURL(address);
    },
  };
}
