import { publicFiles } from '@/features/seo/view/public-files';

export const dynamic = 'force-static';

export async function GET() {
  return publicFiles.llmsFull();
}
