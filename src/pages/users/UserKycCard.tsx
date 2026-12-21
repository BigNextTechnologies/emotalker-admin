import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, FileText } from 'lucide-react';
import { getPanDocument, getUserKyc, type UserKyc } from '@/api/kyc';
import { isApiError } from '@/api/errors';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/common/States';
import { Pill, type Tone } from '@/components/common/Pill';
import { ExactTime } from '@/components/common/DateTime';
import { humanize } from '@/lib/format';
import { toastError } from '@/lib/forms';

type NameMatch = UserKyc['pan_upi_name_match_result'];

const KYC_STATUS: Record<UserKyc['kyc_status'], { tone: Tone; label: string }> = {
  VERIFIED: { tone: 'lagoon', label: 'Verified' },
  PARTIALLY_VERIFIED: { tone: 'marigold', label: 'Partially verified' },
  PENDING: { tone: 'lilac', label: 'Pending' },
  NOT_VERIFIED: { tone: 'rose', label: 'Not verified' },
  NOT_STARTED: { tone: 'mute', label: 'Not started' },
};

const MATCH_TONE: Record<NameMatch, Tone> = {
  EXACT_MATCH: 'lagoon',
  MATCH: 'lagoon',
  PARTIAL_MATCH: 'marigold',
  NO_MATCH: 'rose',
  UNAVAILABLE: 'mute',
};

function stepTone(status: string): Tone {
  if (status === 'VERIFIED' || status === 'VALID') return 'lagoon';
  if (status === 'PENDING') return 'lilac';
  return 'rose';
}

function MatchPill({ value }: { value: NameMatch | null | undefined }) {
  if (!value) return null;
  return <Pill tone={MATCH_TONE[value]}>{humanize(value.toLowerCase())}</Pill>;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line/50 py-2 last:border-0">
      <dt className="text-sm text-soft">{label}</dt>
      <dd className="min-w-0 break-words text-right text-sm">{children ?? <span className="text-mute">—</span>}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-mute">{title}</h3>
      {children}
    </section>
  );
}

/** Shows an already-fetched PAN PDF from a blob URL. */
function PanCardDialog({ userId, url, onClose }: { userId: string; url: string | null; onClose: () => void }) {
  return (
    <Dialog open={url !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex h-[calc(100dvh-32px)] max-w-4xl flex-col">
        <DialogHeader>
          <DialogTitle>PAN card</DialogTitle>
          <DialogDescription>From DigiLocker. Identity document: don't share it outside the team. This view is in the audit log.</DialogDescription>
        </DialogHeader>
        {url && (
          <>
            <iframe title="PAN card PDF" src={url} className="min-h-0 w-full flex-1 rounded-control border border-line bg-white" />
            <div className="mt-3 flex justify-end">
              <Button asChild variant="ghost" size="sm">
                <a href={url} download={`pan-${userId}.pdf`}>
                  <Download /> Download PDF
                </a>
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Host KYC: latest PAN and UPI verifications, and the DigiLocker PAN PDF when one is stored. */
export function UserKycCard({ userId }: { userId: string }) {
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['users', 'kyc', userId], queryFn: ({ signal }) => getUserKyc(userId, signal) });
  const kyc = q.data;
  const overall = kyc ? KYC_STATUS[kyc.kyc_status] : null;

  // Fetched only on click: every download of the PDF is written to the audit log.
  const pdf = useMutation({
    mutationFn: () => getPanDocument(userId),
    onSuccess: (blob) => setPdfUrl(URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))),
    onError: (e) => toastError(e, "Couldn't load the PAN card"),
  });
  const closePdf = () => setPdfUrl(null);
  useEffect(() => () => void (pdfUrl && URL.revokeObjectURL(pdfUrl)), [pdfUrl]);

  return (
    <Card role="region" aria-label="KYC verification">
      <CardHeader>
        <CardTitle>KYC verification</CardTitle>
        {overall && <Pill tone={overall.tone}>{overall.label}</Pill>}
      </CardHeader>
      <CardContent>
        {q.isLoading ? (
          <Skeleton className="h-32" />
        ) : isApiError(q.error) && q.error.status === 404 ? (
          // The summary endpoint never answers 404 for a user, so a 404 means the API predates it.
          <p className="text-sm text-soft">KYC details need a backend update that isn't deployed yet (GET /api/v1/admin/kyc/users/{'{id}'}).</p>
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} className="py-6" />
        ) : !kyc || kyc.kyc_status === 'NOT_STARTED' ? (
          <p className="text-sm text-soft">This user hasn't started PAN or UPI verification.</p>
        ) : (
          <div className="space-y-5">
            <div className="grid gap-6 lg:grid-cols-2">
              <Section title="PAN">
                {kyc.pan ? (
                  <dl>
                    <Row label="Status">
                      <Pill tone={stepTone(kyc.pan.status)}>{humanize(kyc.pan.status.toLowerCase())}</Pill>
                    </Row>
                    <Row label="Method">{kyc.pan.verification_method === 'DIGILOCKER' ? 'DigiLocker' : 'PAN number'}</Row>
                    <Row label="PAN">{kyc.pan.masked_pan ? <span className="font-mono">{kyc.pan.masked_pan}</span> : null}</Row>
                    <Row label="Name on PAN">{kyc.pan.registered_name}</Row>
                    <Row label="Matches profile name">
                      <MatchPill value={kyc.pan.name_match_result} />
                    </Row>
                    <Row label="Verified">{kyc.pan.verified_at ? <ExactTime value={kyc.pan.verified_at} /> : null}</Row>
                  </dl>
                ) : (
                  <p className="py-2 text-sm text-soft">Not submitted.</p>
                )}
              </Section>
              <Section title="UPI">
                {kyc.upi ? (
                  <dl>
                    <Row label="Status">
                      <Pill tone={stepTone(kyc.upi.status)}>{humanize(kyc.upi.status.toLowerCase())}</Pill>
                    </Row>
                    <Row label="UPI ID">
                      <span className="font-mono">{kyc.upi.vpa}</span>
                    </Row>
                    <Row label="Name at bank">{kyc.upi.name_at_bank}</Row>
                    <Row label="Matches profile name">
                      <MatchPill value={kyc.upi.name_match_result} />
                    </Row>
                    <Row label="Verified">{kyc.upi.verified_at ? <ExactTime value={kyc.upi.verified_at} /> : null}</Row>
                  </dl>
                ) : (
                  <p className="py-2 text-sm text-soft">Not submitted.</p>
                )}
              </Section>
            </div>
            <dl className="border-t border-line/50 pt-2">
              <Row label="PAN name matches bank name">
                <MatchPill value={kyc.pan_upi_name_match_result} />
              </Row>
            </dl>
            {kyc.has_pan_document && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line/60 p-3">
                <p className="text-sm text-soft">PAN card PDF from DigiLocker is on file.</p>
                <Button size="sm" variant="ghost" onClick={() => pdf.mutate()} loading={pdf.isPending}>
                  <FileText /> View PAN card
                </Button>
              </div>
            )}
          </div>
        )}
      </CardContent>
      <PanCardDialog userId={userId} url={pdfUrl} onClose={closePdf} />
    </Card>
  );
}
