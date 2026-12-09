import { useEffect } from 'react';

const SITE_NAME = 'Front Row';

export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} | ${SITE_NAME}` : `${SITE_NAME} | Live concerts`;
  }, [title]);
}
