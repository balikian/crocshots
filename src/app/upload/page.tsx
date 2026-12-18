import type { Metadata } from 'next';
import { Nav } from '@/components/Nav';
import { UploadForm } from './UploadForm';

export const metadata: Metadata = {
  title: 'Upload a shot',
  description: 'Post a shot of someone in Crocs and let everyone vote Croc or Not.',
};

export default function UploadPage() {
  return (
    <div className="page">
      <Nav current="upload" />
      <main className="page-main" style={{ maxWidth: 640 }}>
        <h1 className="page-title">Upload a shot</h1>
        <p className="page-lede">
          Someone in Crocs. Everyone else decides: Croc or Not. Each shot goes live once it’s been checked.
        </p>
        <UploadForm />
      </main>
    </div>
  );
}
