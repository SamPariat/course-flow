import { publicFiles } from '@/features/seo/view/public-files';

export const dynamic = 'force-static';
// eslint-disable-next-line unicorn/consistent-boolean-name -- Next.js reads this name.
export const dynamicParams = false;

export async function generateStaticParams() {
  return publicFiles.markdownParams();
}

export async function GET(_request: Request, { params }: { readonly params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  return publicFiles.markdown(path);
}
