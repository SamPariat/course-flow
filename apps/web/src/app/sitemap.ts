import { publicFiles } from '@/features/seo/view/public-files';

export const dynamic = 'force-static';

export default async function sitemap() {
  return publicFiles.sitemap();
}
