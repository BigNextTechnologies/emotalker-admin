import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/common/CopyButton';

// High error correction so the code still scans when printed small or on a curved cup.
const OPTIONS = { errorCorrectionLevel: 'H' as const, margin: 2, color: { dark: '#000000', light: '#FFFFFF' } };

function download(href: string, filename: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** QR code for a campaign or batch link, with PNG/SVG download and a print sheet. */
export function QrCode({ value, filename, title, size = 200 }: { value: string; filename: string; title: string; size?: number }) {
  const [png, setPng] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    QRCode.toDataURL(value, { ...OPTIONS, width: 1024 })
      .then((url) => live && setPng(url))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [value]);

  const downloadSvg = async () => {
    const svg = await QRCode.toString(value, { ...OPTIONS, type: 'svg' });
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    download(url, `${filename}.svg`);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const print = () => {
    if (!png) return;
    const w = window.open('', '_blank', 'width=600,height=700');
    if (!w) return;
    w.document.write(
      `<!doctype html><title>${escapeHtml(title)}</title><style>body{font-family:sans-serif;text-align:center;padding:24px}img{width:80mm;height:80mm}p{word-break:break-all;font-size:11px}</style>` +
        `<h2>${escapeHtml(title)}</h2><img src="${png}" alt=""><p>${escapeHtml(value)}</p><script>window.onload=()=>{window.print()}</script>`,
    );
    w.document.close();
  };

  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
      <div className="shrink-0 rounded-control bg-white p-2" style={{ width: size + 16, height: size + 16 }}>
        {png ? (
          <img src={png} width={size} height={size} alt={`QR code for ${title}`} />
        ) : (
          <div className="flex size-full items-center justify-center text-xs text-black/60">{failed ? 'Could not draw the QR code' : 'Drawing…'}</div>
        )}
      </div>
      <div className="min-w-0 space-y-2">
        <p className="break-all font-mono text-xs text-soft">{value}</p>
        <div className="flex flex-wrap gap-2">
          <CopyButton value={value} label="Copy link" />
          <Button size="sm" onClick={() => png && download(png, `${filename}.png`)} disabled={!png}>
            <Download /> PNG
          </Button>
          <Button size="sm" onClick={() => void downloadSvg()}>
            <Download /> SVG
          </Button>
          <Button size="sm" onClick={print} disabled={!png}>
            <Printer /> Print
          </Button>
        </div>
      </div>
    </div>
  );
}
