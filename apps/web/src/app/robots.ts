import { publicFiles } from '@/features/seo/view/public-files';

export const dynamic = 'force-static';

export default function robots() {
  return publicFiles.robots();
}
