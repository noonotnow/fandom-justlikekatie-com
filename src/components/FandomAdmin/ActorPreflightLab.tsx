import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchPublicPreviewState, type PublicPreviewState } from './preflightPreviewStatus';
import { PUBLIC_ROUTE_PATHS } from '../../../shared/public-routes.js';
import {
  createMisprint,
  dbSaveCard,
  dbSaveGrid,
  type CardRecord,
  type GridRecord,
  type MisprintReason,
} from '../../utils/collectionDB';
import { persistGridImagesToMedia } from '../../utils/collectionMedia';
import { MISPRINT_REASONS } from '../../utils/misprintReasons';
import { getPublicSession, schedulePublicCollectionSync, syncPublicGrid } from '../../utils/publicAccount';
import { assembleQueryRepairDiagnostic, hasQueryRepairExperiment } from '../../utils/queryRepairDiagnostic';
import { isBlindReviewEvidenceCandidate } from '../../../netlify/functions/lib/blind-review-candidate.js';
// @ts-expect-error Actor packs are shared runtime configuration without a TS declaration.
import { ACTOR_PACKS } from '../../../netlify/functions/lib/actor-packs.js';
import styles from './ActorPreflightLab.module.css';

type AnyRecord = Record<string, any>;
type Pairing = AnyRecord & { vibeKey: string; labels?: string[]; auditState?: string; verdict?: string; eligible?: boolean };
type Actor = AnyRecord & { actorId: string; canonicalName: string; romanizedName?: string; aliases?: string[]; pairings?: Pairing[] };
type BlindBoard = { mode: 'event'|'compiled'; label: string; board?: AnyRecord|null };
type BlindReview = AnyRecord & { status?: 'pending'|'revealed'|'unavailable'; choice?: 'event'|'compiled'|'neither'; agreement?: boolean; systemWinner?: string; presentationOrder?: string[]; boards?: BlindBoard[]; reasonCodes?: string[]; note?: string };
type BoardDiagnostic = { available?: boolean; completeProposalAvailable?: boolean; proposal?: AnyRecord|null; requiredCount?: number; candidateCount?: number; usableCount?: number; distinctUsableCount?: number; largestFamilyCount?: number; largestDistinctFamilyCount?: number; coreAnchorCount?: number; heroFulfillment?: number; reasonCodes?: string[]; reasonCode?: string|null; summary?: string };

type RunnerUpDiagnostic = { available?: boolean; minimumCardDifference?: number; qualifiedProposalCount?: number; meaningfulAlternativeCount?: number; rejectedForCardOverlap?: number; rejectedForSameArgument?: number; summary?: string };
type AuditContract = { status?: 'current'|'legacy'; isCurrent?: boolean; isLegacy?: boolean; legacyReasons?: string[]; currentVersions?: AnyRecord };
type PublicationJoinReceipt = {
  readOnly?: boolean;
  counts?: Record<'matched'|'missing'|'ambiguous'|'identity_unavailable',number>;
  occurrences?: Array<AnyRecord & {
    auditOccurrenceId?: string;
    auditIndex?: number;
    status?: 'matched'|'missing'|'ambiguous'|'identity_unavailable';
    matches?: Array<AnyRecord & { publicationDate?: string; position?: number }>;
  }>;
};
type Run = AnyRecord & { runId?: string; scope?: string; curationVersion?: number; identityProfileVersion?: number; aestheticClusterVersion?: number; promiseContractVersion?: number; queryRuns?: AnyRecord[]; rawResults?: AnyRecord[]; rejections?: AnyRecord[]; identityEvidence?: AnyRecord; detectedEvents?: AnyRecord[]; boardDiagnostics?: { event?: BoardDiagnostic; compiled?: BoardDiagnostic }; runnerUpDiagnostics?: { event?: RunnerUpDiagnostic; compiled?: RunnerUpDiagnostic }; partialClusters?: AnyRecord[]; strongestEvent?: AnyRecord; strongestCompiled?: AnyRecord; winner?: AnyRecord; alternate?: AnyRecord; curationReceipt?: AnyRecord; blindReview?: BlindReview; auditContract?: AuditContract; humanVisualJudgments?: AnyRecord[]; visualJudgmentQueue?: AnyRecord[]; humanProxyComparison?: AnyRecord; publicationJoinReceipt?: PublicationJoinReceipt };

function confirmsCompleteProposal(diagnostic?: BoardDiagnostic) {
  return Boolean(
    diagnostic?.completeProposalAvailable
    || (
      diagnostic?.reasonCode === 'promise_not_fulfilled'
      && Number(diagnostic.coreAnchorCount) >= Number(diagnostic.requiredCount ?? 9)
    )
    || diagnostic?.reasonCode === 'hero_not_fulfilled',
  );
}

function completeProposalCardCount(run?: Run|null) {
  if (Number.isFinite(Number(run?.completeProposalCardCount))) {
    return Number(run?.completeProposalCardCount);
  }
  return Math.max(
    0,
    ...Object.values(run?.boardDiagnostics ?? {}).map(diagnostic =>
      confirmsCompleteProposal(diagnostic) && Array.isArray(diagnostic?.proposal?.candidates)
        ? diagnostic.proposal.candidates.length
        : 0),
  );
}

type RescueExport = {
  gridId: string;
  runId: string;
  receiptId: string;
  arrangedAt: string;
  exportedAt: string;
  actor: { id: string; name: string; nameEn: string; accentColor: string };
  vibe: { key: string; label: string; labelEn: string; emoji: string; subtitle: string; subtitleEn: string; searchSpell: string };
  candidates: Array<{ candidateId: string; query?: string; title?: string; source?: string; link?: string; thumbnail?: string }>;
};
const EMPTY_RECORDS: AnyRecord[] = [];

const VERDICTS = ['approved','approved_override','needs_query_work','needs_curation_work','insufficient_material','identity_risk','do_not_schedule'];
const VERDICT_LABELS: Record<string, string> = { approved: 'Approved', approved_override: 'Approved with override', needs_query_work: 'Needs query work', needs_curation_work: 'Needs curation work', insufficient_material: 'Insufficient material', identity_risk: 'Identity risk', do_not_schedule: 'Do not schedule' };
const DISAGREEMENT_REASONS: Array<[string,string]> = [
  ['better_individual_cards','Better individual cards'],
  ['stronger_overall_cohesion','Stronger overall cohesion'],
  ['event_repetition_intentional','Event repetition felt intentional'],
  ['event_repetition_redundant','Event repetition felt redundant'],
  ['compiled_board_varied','Compiled board felt varied'],
  ['compiled_board_random','Compiled board felt random'],
  ['wrong_vibe','Wrong vibe'],
  ['wrong_actor','Wrong actor'],
  ['bad_arrangement','Bad arrangement'],
  ['other_editorial_instinct','Other editorial instinct'],
];
const CHALLENGE_REASONS: Array<[string,string]> = [
  ['stronger_vibe_match','Stronger Vibe match'],
  ['better_silhouette','Better silhouette'],
  ['better_costume_continuity','Better costume continuity'],
  ['better_character_match','Better character match'],
  ['intentional_similarity','Intentional similarity'],
  ['better_composition','Better composition'],
  ['better_hero_image','Better hero image'],
  ['not_collage_duplicate_or_bts','Not actually a collage, duplicate, or BTS image'],
  ['other_editorial_instinct','Other editorial instinct'],
];
const api = async (body?: AnyRecord, query?: AnyRecord, signal?:AbortSignal) => { const queryString = query ? `?${new URLSearchParams(Object.entries(query).filter(([,value]) => value !== undefined && value !== '') as [string,string][]).toString()}` : ''; const response = await fetch(`/.netlify/functions/actor-audits${queryString}`, { method: body ? 'POST' : 'GET', cache:'no-store', headers: body ? {'Content-Type':'application/json'} : undefined, body: body ? JSON.stringify(body) : undefined, credentials:'include', signal }); const result = await response.json().catch(() => null); if (!response.ok) throw Object.assign(new Error(result?.error || 'Actor audit desk unavailable.'), {status:response.status,payload:result}); return result; };
const text = (value: unknown) => Array.isArray(value)
  ? value.map(item => typeof item === 'object' && item ? JSON.stringify(item) : String(item)).join(' · ')
  : typeof value === 'object' && value ? JSON.stringify(value, null, 2) : String(value ?? '—');
const date = (value: unknown) => value ? new Date(String(value)).toLocaleString() : 'Not run';

function finalizeCacheDiagnosticComparisons(comparisons:AnyRecord[]) {
  const sideSets:{normal:Set<string>[];bypassed:Set<string>[]}={normal:[],bypassed:[]};
  const finalized=comparisons.map(comparison=>{
    const normalIds=new Set<string>((comparison.normal?.resultIdentities??[]).map((item:AnyRecord)=>item.identity));
    const bypassedIds=new Set<string>((comparison.bypassed?.resultIdentities??[]).map((item:AnyRecord)=>item.identity));
    sideSets.normal.push(normalIds); sideSets.bypassed.push(bypassedIds);
    const bypassOnly=[...new Map<string,AnyRecord>((comparison.bypassed?.resultIdentities??[]).filter((item:AnyRecord)=>!normalIds.has(item.identity)).map((item:AnyRecord)=>[item.identity,item])).values()];
    const normalOnly=[...new Map<string,AnyRecord>((comparison.normal?.resultIdentities??[]).filter((item:AnyRecord)=>!bypassedIds.has(item.identity)).map((item:AnyRecord)=>[item.identity,item])).values()];
    const identityCaptureComplete=Boolean(comparison.normal&&comparison.bypassed&&!comparison.normal?.resultIdentityCapture?.truncated&&!comparison.bypassed?.resultIdentityCapture?.truncated);
    return {...comparison,resultIdentityComparison:identityCaptureComplete?{
      normalUniqueCount:normalIds.size,bypassedUniqueCount:bypassedIds.size,
      sharedCount:[...normalIds].filter(identity=>bypassedIds.has(identity)).length,
      bypassOnlyCount:bypassOnly.length,normalOnlyCount:normalOnly.length,bypassOnly,normalOnly,
    }:null};
  });
  const sideCaptureComplete={normal:comparisons.every(item=>!item.normal||!item.normal.resultIdentityCapture?.truncated),bypassed:comparisons.every(item=>!item.bypassed||!item.bypassed.resultIdentityCapture?.truncated)};
  const summarizeSide=(side:'normal'|'bypassed')=>{
    if(!sideCaptureComplete[side])return null;
    const sets=sideSets[side]; const union=new Set(sets.flatMap(set=>[...set]));
    const occurrenceCount=sets.reduce((total,set)=>total+set.size,0);
    const crossQueryOverlaps=sets.flatMap((current,queryIndex)=>sets.slice(0,queryIndex).map((earlier,earlierQueryIndex)=>({
      queryIndex,earlierQueryIndex,exactImageIdentityOverlapCount:[...current].filter(identity=>earlier.has(identity)).length,
    })).filter(item=>item.exactImageIdentityOverlapCount>0));
    return {occurrenceCount,uniqueImageIdentityCount:union.size,repeatedAcrossQueryCount:occurrenceCount-union.size,crossQueryOverlaps};
  };
  const normal=summarizeSide('normal'); const bypassed=summarizeSide('bypassed');
  const normalUnion=new Set(sideSets.normal.flatMap(set=>[...set]));
  const bypassedUnion=new Set(sideSets.bypassed.flatMap(set=>[...set]));
  const coverage={queryCount:comparisons.length,normalCompleteCount:comparisons.filter(item=>item.normal).length,bypassedCompleteCount:comparisons.filter(item=>item.bypassed).length,pairedCompleteCount:comparisons.filter(item=>item.normal&&item.bypassed).length,normalIdentityCaptureComplete:sideCaptureComplete.normal,bypassedIdentityCaptureComplete:sideCaptureComplete.bypassed,identityCaptureComplete:sideCaptureComplete.normal&&sideCaptureComplete.bypassed,complete:false};
  coverage.complete=coverage.pairedCompleteCount===coverage.queryCount&&coverage.identityCaptureComplete;
  return {comparisons:finalized,retrievalComparison:{
    diagnosticOnly:true,
    identityRule:'Exact strongest image digest or canonical image URL, falling back to canonical result URL; no perceptual similarity.',
    coverage,normal,bypassed,
    bypassOnlyUniqueCount:coverage.complete?[...bypassedUnion].filter(identity=>!normalUnion.has(identity)).length:null,
    normalOnlyUniqueCount:coverage.complete?[...normalUnion].filter(identity=>!bypassedUnion.has(identity)).length:null,
    sharedUniqueCount:coverage.complete?[...normalUnion].filter(identity=>bypassedUnion.has(identity)).length:null,
    uniqueYieldDelta:coverage.complete?bypassed!.uniqueImageIdentityCount-normal!.uniqueImageIdentityCount:null,
  }};
}

const proxiedImageUrl = (url: string) => url.startsWith('/.netlify/functions/image-proxy?')
  ? url
  : `/.netlify/functions/image-proxy?url=${encodeURIComponent(url)}`;

const visualJudgmentCandidates = (run?: Run|null) => Array.isArray(run?.visualJudgmentQueue)
  ? run.visualJudgmentQueue
  : (run?.calibrationAnalysis?.candidates??EMPTY_RECORDS)
    .filter(isBlindReviewEvidenceCandidate);
export const ActorPreflightLab: React.FC = () => {
  const handoff = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return {
      actorId: params.get('actorId') ?? '',
      vibeKey: params.get('vibeKey') ?? '',
      runId: params.get('runId') ?? '',
      receiptId: params.get('receiptId') ?? '',
    };
  }, []);
  const [actors,setActors] = useState<Actor[]>([]); const [actorId,setActorId] = useState(''); const [vibeKey,setVibeKey] = useState('');
  const [run,setRun] = useState<Run|null>(null); const [currentRun,setCurrentRun] = useState<Run|null>(null); const [loading,setLoading] = useState(true); const [busy,setBusy] = useState(''); const [notice,setNotice] = useState(''); const [railOpen,setRailOpen] = useState(true); const [reloadActors,setReloadActors] = useState(0);
  const visualJudgmentsInFlight=useRef(new Set<string>());
  const auditHistorySelection=useRef(0);
  const auditHistoryRequest=useRef<AbortController|null>(null);
  const readinessRequest=useRef(0);
  const [readinessCheck,setReadinessCheck]=useState<{key:string;status:'checking'|'verified'|'unavailable'}>({key:'',status:'checking'});
  const [handoffReadOnly,setHandoffReadOnly] = useState(false);
  const [scope,setScope] = useState('full'); const [verdict,setVerdict] = useState(''); const [notes,setNotes] = useState(''); const [priorRuns,setPriorRuns] = useState<Run[]>([]);
  const [calibrationProfile,setCalibrationProfile] = useState<AnyRecord|null>(null);
  const [cacheDiagnostics,setCacheDiagnostics] = useState<Record<string,AnyRecord>>({});
  const [queryRepairDiagnostic,setQueryRepairDiagnostic] = useState<AnyRecord|null>(null);
  const [vibeConfirmed,setVibeConfirmed] = useState(false); const [publishableConfirmed,setPublishableConfirmed] = useState(false);
  const [rescuePreferred,setRescuePreferred] = useState(false); const [preferredRescueReceiptId,setPreferredRescueReceiptId] = useState('');
  const [backfillDate,setBackfillDate] = useState('');
  const [editorialCopy,setEditorialCopy] = useState('');
  const [previewStatus,setPreviewStatus] = useState('');
  const previewSelectionToken=useRef(0);
  const [packPreviewStates,setPackPreviewStates] = useState<Record<string,PublicPreviewState>>({});
  const [packAttempts,setPackAttempts] = useState<Record<number,{ status:string; reasonCode?:string; cardPosition?:number; attemptedAt?:string }>>({});
  const [packAttemptsUnavailable,setPackAttemptsUnavailable] = useState(false);
  const [packHealthLoading,setPackHealthLoading] = useState(false);
  const [packHealthRefresh,setPackHealthRefresh] = useState(0);
  const [cardHealth,setCardHealth] = useState<Record<number,'healthy'|'unavailable'|'error'>>({});
  const [cardHealthBusy,setCardHealthBusy] = useState(false);
  const cardHealthAbort=useRef<AbortController|null>(null);
  const [auditTo,setAuditTo] = useState(()=>new Date().toISOString().slice(0,10));
  const [auditFrom,setAuditFrom] = useState(()=>new Date(Date.now()-89*86_400_000).toISOString().slice(0,10));
  const [disagreementReasons,setDisagreementReasons] = useState<string[]>([]); const [editorialNote,setEditorialNote] = useState('');
  function clearHandoff() {
    const url = new URL(window.location.href);
    for (const key of ['actorId','vibeKey','runId','receiptId']) url.searchParams.delete(key);
    window.history.replaceState(window.history.state, '', `${url.pathname}?${url.searchParams.toString()}${url.hash}`);
  }
  useEffect(() => { let live=true; setLoading(true); api(undefined,{view:'actors'}).then(result => { if(live) { const next = result.actors ?? []; setActors(next); const requestedActor=next.find((item:Actor)=>item.actorId===handoff.actorId); const selectedActor=requestedActor??next[0]; if(selectedActor) { setActorId(selectedActor.actorId); setVibeKey(selectedActor.pairings?.some((item:AnyRecord)=>item.vibeKey===handoff.vibeKey)?handoff.vibeKey:selectedActor.pairings?.[0]?.vibeKey??''); } if(handoff.actorId&&!requestedActor)setNotice(`Actor ${handoff.actorId} from the retirement warning is no longer available.`); else setNotice(''); } }).catch(e=>live&&setNotice(e.message)).finally(()=>live&&setLoading(false)); return()=>{live=false}; },[handoff.actorId,handoff.vibeKey,reloadActors]);
  const readinessKey=`${actorId}/${vibeKey}`;
  const readinessVerified=readinessCheck.key===readinessKey&&readinessCheck.status==='verified';
  const actor = useMemo(()=>actors.find(item=>item.actorId===actorId),[actors,actorId]);
  const storedPairing=actor?.pairings?.find(item=>item.vibeKey===vibeKey);
  const pairing=storedPairing&&!readinessVerified?{...storedPairing,eligible:false}:storedPairing;
  async function refreshPublicationReadiness() {
    const request=++readinessRequest.current;
    setReadinessCheck({key:readinessKey,status:'checking'});
    try {
      // The pairing GET uses actor-audit.js's canonical release authority check.
      // Refresh summaries only: never replace unsaved notes, choices or boards.
      const result=await api(undefined,{actorId,vibeKey});
      if(request!==readinessRequest.current)return null;
      const summary=result.pairing;
      if(result.actorId!==actorId||summary?.vibeKey!==vibeKey||!(summary.eligible===null||typeof summary.eligible==='boolean')) {
        throw new Error('The current release approval could not be verified.');
      }
      setActors(current=>current.map(item=>item.actorId===actorId?{
        ...item,pairings:item.pairings?.map(pair=>pair.vibeKey===vibeKey?summary:pair),
      }:item));
      setReadinessCheck({key:readinessKey,status:'verified'});
      return summary as Pairing;
    } catch(error) {
      if(request!==readinessRequest.current)return null;
      setReadinessCheck({key:readinessKey,status:'unavailable'});
      setNotice(error instanceof Error?error.message:'The current release approval could not be verified.');
      return null;
    }
  }
  useEffect(()=>{
    if(!actorId||!vibeKey)return;
    const refresh=()=>{void refreshPublicationReadiness()};
    refresh();
    window.addEventListener('focus',refresh);
    return()=>{window.removeEventListener('focus',refresh);readinessRequest.current+=1};
  },[actorId,vibeKey]);
  async function requireCurrentPublicationApproval() {
    const summary=await refreshPublicationReadiness();
    if(!summary)return false;
    if(summary.eligible!==true||summary.currentRunId!==currentRun?.runId||run?.runId!==currentRun?.runId) {
      setNotice(summary.currentReviewRequirement?.message||'The release approval changed. Open the current audit and complete its review before publishing.');
      return false;
    }
    return true;
  }
  const packHealthKey = actor?.pairings?.map(item=>`${item.vibeIdx}:${item.currentRunId}:${item.verdict}:${item.eligible}`).join('|') || '';
  useEffect(()=>{
    const pairings = actor?.pairings?.filter(item=>Number.isInteger(item.vibeIdx)) || [];
    let live=true;
    setPackPreviewStates({});
    setPackAttempts({});
    setPackAttemptsUnavailable(false);
    if (!actorId || !pairings.length) {setPackHealthLoading(false);return}
    setPackHealthLoading(true);
    const attempts = fetch(`/.netlify/functions/preflight-preview-health?${new URLSearchParams({actorId})}`,{
      credentials:'same-origin',cache:'no-store',
    }).then(async response=>{
      if(!response.ok) return null;
      const body=await response.json();
      return body.actorId===actorId&&Array.isArray(body.attempts)?body.attempts:null;
    }).catch(()=>null);
    void Promise.all([
      Promise.all(pairings.map(async item=>[item.vibeKey,await fetchPublicPreviewState(actorId,item.vibeIdx)] as const)),
      attempts,
    ]).then(([results,history])=>{
      if(!live)return;
      setPackPreviewStates(Object.fromEntries(results));
      setPackAttemptsUnavailable(!history);
      if(history)setPackAttempts(Object.fromEntries(history.map((item:AnyRecord)=>[item.vibeIdx,item])));
    })
      .finally(()=>{if(live)setPackHealthLoading(false)});
    return()=>{live=false};
  },[actorId,packHealthKey,packHealthRefresh]);
  useEffect(()=>{
    previewSelectionToken.current += 1;
    cardHealthAbort.current?.abort();
    setCardHealth({});
    setCardHealthBusy(false);
    setPreviewStatus('');
    setBusy(current=>current==='public-preview'||current==='check-preview'?'':current);
  },[actorId,vibeKey]);
  const packVibe: AnyRecord | undefined = ACTOR_PACKS.find((item: AnyRecord)=>item.id===actorId)?.vibes?.[Number(pairing?.vibeIdx)];
  const builtInPreviewCopy = [packVibe?.supportingCopy_en, packVibe?.supportingCopy, packVibe?.subtitle_en, packVibe?.subtitle]
    .find(value => typeof value === 'string' && value.trim().length >= 40
      && value.trim().length <= 1000 && !/(?:https?:\/\/|www\.|[<>])|\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b/i.test(value))?.trim() || '';
  const cacheDiagnostic=cacheDiagnostics[scope];
  const visibleCacheDiagnostic=cacheDiagnostic?.actorId===actorId&&cacheDiagnostic?.vibeKey===vibeKey&&cacheDiagnostic?.scope===scope?cacheDiagnostic:null;
  const visibleQueryRepairDiagnostic=queryRepairDiagnostic?.actorId===actorId&&queryRepairDiagnostic?.vibeKey===vibeKey?queryRepairDiagnostic:null;
  useEffect(()=>{setQueryRepairDiagnostic(null)},[scope]);
  useEffect(() => { auditHistorySelection.current+=1; auditHistoryRequest.current?.abort(); auditHistoryRequest.current=null; setRun(null); setCurrentRun(null); setPriorRuns([]); setCalibrationProfile(null); setCacheDiagnostics({}); setVerdict(''); setNotes(''); setVibeConfirmed(false); setPublishableConfirmed(false); setRescuePreferred(false); setPreferredRescueReceiptId(''); setBackfillDate(''); setEditorialCopy(''); setDisagreementReasons([]); setEditorialNote(''); setHandoffReadOnly(false); if(!actorId||!vibeKey)return; let live=true; api(undefined,{actorId,vibeKey}).then(async result=>{const requestedRunId=handoff.runId&&actorId===handoff.actorId&&vibeKey===handoff.vibeKey?handoff.runId:result.currentRun?.runId;const selectedDetail=requestedRunId?await api(undefined,{actorId,vibeKey,runId:requestedRunId,receiptId:requestedRunId===handoff.runId?handoff.receiptId:''}):null;if(live){const preference=result.currentRun?.operatorVerdict?.rescuePreference;const selectedRun=selectedDetail?.run??result.currentRun??null;const current=selectedRun?.runId===result.currentRun?.runId?selectedRun:result.currentRun??null;setRun(selectedRun); setCurrentRun(current); setHandoffReadOnly(Boolean(handoff.runId&&selectedDetail?.run)); setPriorRuns(selectedDetail?.run&&selectedDetail.run.runId!==result.currentRun?.runId?[selectedDetail.run,...(result.priorRuns??[]).filter((item:Run)=>item.runId!==selectedDetail.run.runId)]:result.priorRuns??[]); setCalibrationProfile(result.calibrationProfile ?? null); setCacheDiagnostics(result.cacheDiagnostics ?? {}); setVerdict(result.verdict ?? ''); setNotes(result.notes ?? ''); setVibeConfirmed(result.currentRun?.operatorVerdict?.vibeConfirmed === true); setPublishableConfirmed(result.currentRun?.operatorVerdict?.publishableConfirmed === true); setRescuePreferred(preference?.preferred === true); setPreferredRescueReceiptId(preference?.rescueReceiptId ?? ''); setDisagreementReasons(selectedRun?.blindReview?.reasonCodes ?? []); setEditorialNote(selectedRun?.blindReview?.note ?? ''); if(handoff.runId&&selectedDetail?.run)setNotice(`Opened source receipt ${handoff.receiptId} from audit ${handoff.runId}.`);}}).catch(e=>live&&setNotice(e.message)); return()=>{live=false}; },[actorId,vibeKey,handoff.actorId,handoff.vibeKey,handoff.runId,handoff.receiptId]);
  function applyRefresh(result:AnyRecord) { if ('calibrationProfile' in result) setCalibrationProfile(result.calibrationProfile ?? null); if (result.actors) setActors(result.actors); else if (result.actor) setActors(current => current.map(item => item.actorId === result.actor.actorId ? result.actor : item)); if(result.actor?.actorId===actorId&&result.actor.pairings?.some((item:Pairing)=>item.vibeKey===vibeKey&&typeof item.eligible==='boolean')) { readinessRequest.current+=1; setReadinessCheck({key:readinessKey,status:'verified'}); } }
  async function startAudit(nextScope:string) {
    setBusy(nextScope);
    setNotice('');
    try {
      const started=await api({action:'run',actorId,vibeKey,scope:nextScope});
      applyRefresh(started);

      // Re-read the saved run before announcing success. The audit can take long
      // enough for an intermediary response to lose the pending board payload,
      // while this detail endpoint is the authoritative stored snapshot.
      const refreshed=await api(undefined,{actorId,vibeKey});
      const startedRunId=started.currentRun?.runId;
      const result=refreshed;
      const nextRun=result.currentRun ?? null;
      if(!nextRun) throw new Error('The audit was saved, but its review did not load. Refresh this page to open the saved run.');
      if(nextRun.blindReview?.status==='pending') {
        const boards=nextRun.blindReview.boards;
        const hasTwoCompleteBoards=Array.isArray(boards)&&boards.length===2&&boards.every((item:BlindBoard)=>Array.isArray(item.board?.candidates)&&item.board.candidates.length>=9);
        if(!hasTwoCompleteBoards) throw new Error('The audit was saved, but the blinded boards did not load. Refresh this page to open the saved run.');
      }

      setRun(nextRun);
      setCurrentRun(nextRun);
      setPriorRuns(result.priorRuns ?? []);
      setVerdict('');
      setNotes('');
      setVibeConfirmed(false);
      setPublishableConfirmed(false);
      setRescuePreferred(false);
      setPreferredRescueReceiptId('');
      setDisagreementReasons([]);
      setEditorialNote('');
      setNotice(startedRunId && nextRun.runId !== startedRunId
        ? 'Another audit became current while this one finished. Review the current audit below; no choice was submitted for the earlier run.'
        : nextRun.blindReview?.status==='unavailable'
          ? `${nextScope === 'full' ? 'Full' : 'Representative'} audit completed, but it did not produce two complete boards. Review the retained evidence below; one complete board can still ship after both human confirmations.`
          : `${nextScope === 'full' ? 'Full' : 'Representative'} audit completed. Choose between the two boards below.`);
      requestAnimationFrame(()=>document.getElementById('actor-audit-evidence')?.scrollIntoView({behavior:'smooth',block:'start'}));
    } catch(e:any) {
      setNotice(e.message);
    } finally {
      setBusy('');
    }
  }
  async function runCacheDiagnostic() {
    setBusy('cache-diagnostic'); setNotice('');
    try {
      const retained=visibleCacheDiagnostic?.queryContract?.status==='current'
        && visibleCacheDiagnostic?.comparisons?.some((item:AnyRecord)=>item.normalError||item.bypassedError)
        && visibleCacheDiagnostic?.comparisonId
        && Date.parse(visibleCacheDiagnostic?.reservationExpiresAt)>Date.now()
        ? visibleCacheDiagnostic
        : null;
      const manifest=retained??(await api({action:'cache_diagnostic_manifest',actorId,vibeKey,scope})).diagnostic;
      const frozenQueries=Array.isArray(manifest?.frozenQueries)?manifest.frozenQueries:[];
      const previous=Array.isArray(retained?.comparisons)?retained.comparisons:[];
      const comparisons=await Promise.all(frozenQueries.map(async (query:string,queryIndex:number)=>{
        const prior=previous[queryIndex]?.query===query?previous[queryIndex]:{query};
        const fetchSide=async(cacheMode:'default'|'refresh')=>{
          try {
            const result=await api({action:'cache_diagnostic_fetch',actorId,vibeKey,scope,comparisonId:manifest.comparisonId,queryIndex,cacheMode});
            return {search:result.search,error:null};
          } catch(error:any) {
            return {search:null,error:error?.message||'Search request failed.'};
          }
        };
        const normalResult=prior.normal&&!prior.normalError?{search:prior.normal,error:null}:await fetchSide('default');
        const bypassedResult=prior.bypassed&&!prior.bypassedError?{search:prior.bypassed,error:null}:await fetchSide('refresh');
        const normal=normalResult.search;
        const bypassed=bypassedResult.search;
        return {
          query,
          normal,
          bypassed,
          normalError:normalResult.error,
          bypassedError:bypassedResult.error,
          sameResultFingerprint:normal&&bypassed?normal?.resultFingerprint===bypassed?.resultFingerprint:null,
          sameProviderFetchOrder:normal&&bypassed?JSON.stringify(normal?.providerFetchOrder??[])===JSON.stringify(bypassed?.providerFetchOrder??[]):null,
        };
      }));
      const finalized=finalizeCacheDiagnosticComparisons(comparisons);
      const diagnostic={...manifest,schemaVersion:2,comparedAt:new Date().toISOString(),...finalized};
      const saved=(await api({action:'cache_diagnostic_receipt',actorId,vibeKey,scope,comparisonId:diagnostic.comparisonId,reservationExpiresAt:diagnostic.reservationExpiresAt,frozenQueries:diagnostic.frozenQueries,comparedAt:diagnostic.comparedAt,comparisons:diagnostic.comparisons})).diagnostic;
      setCacheDiagnostics(current=>({...current,[scope]:saved}));
      const failedSides=comparisons.reduce((count:number,item:AnyRecord)=>count+Number(Boolean(item.normalError))+Number(Boolean(item.bypassedError)),0);
      setNotice(failedSides
        ? `${failedSides} search ${failedSides===1?'request needs':'requests need'} retry. Completed comparisons were retained; no audit or eligibility record was changed.`
        : 'Normal and cache-bypassed searches compared on one frozen query set. No audit or eligibility record was changed.');
    } catch(e:any){setNotice(e.message)} finally{setBusy('')}
  }
  async function runQueryRepairDiagnostic() {
    setBusy('query-repair-diagnostic'); setNotice('');
    try {
      const manifest=(await api({action:'query_repair_manifest',actorId,vibeKey})).diagnostic;
      const fetchCount=(manifest?.baselineQueries?.length??0)+(manifest?.alternatives?.length??0);
      const fetched=await Promise.all(Array.from({length:fetchCount},async(_,fetchIndex)=>{
        try{return await api({action:'query_repair_fetch',actorId,vibeKey,experimentId:manifest.experimentId,fetchIndex})}
        catch(error:any){return {fetchIndex,error:error?.message||'Search request failed.'}}
      }));
      const diagnostic=assembleQueryRepairDiagnostic(manifest,fetched);
      setQueryRepairDiagnostic(diagnostic);
      const failures=fetched.filter((item:AnyRecord)=>item.error).length;
      setNotice(failures
        ? `${failures} query-repair search ${failures===1?'failed':'searches failed'}. No production query was changed.`
        : 'Two bounded query replacements were measured against one frozen baseline. No production query was changed.');
    } catch(e:any){setNotice(e.message)} finally{setBusy('')}
  }
  async function saveBlindChoice(choice:'event'|'compiled'|'neither') { if(!currentRun?.runId||run?.runId!==currentRun.runId)return; setBusy('blind-choice'); setNotice(''); try { const result=await api({action:'blind_choice',actorId,vibeKey,runId:currentRun.runId,choice}); applyRefresh(result); setRun(result.currentRun ?? null); setCurrentRun(result.currentRun ?? null); setPriorRuns(result.priorRuns ?? []); setDisagreementReasons(result.currentRun?.blindReview?.reasonCodes ?? []); setEditorialNote(result.currentRun?.blindReview?.note ?? ''); setNotice('Independent choice recorded. The system result is now revealed.'); } catch(e:any){setNotice(e.message)} finally{setBusy('')} }
  async function saveDisagreement(event:React.FormEvent) { event.preventDefault(); if(!currentRun?.runId||run?.runId!==currentRun.runId)return; setBusy('reasons'); setNotice(''); try { const result=await api({action:'blind_reasons',actorId,vibeKey,runId:currentRun.runId,reasonCodes:disagreementReasons,note:editorialNote}); applyRefresh(result); setRun(result.currentRun ?? null); setCurrentRun(result.currentRun ?? null); setPriorRuns(result.priorRuns ?? []); setDisagreementReasons(result.currentRun?.blindReview?.reasonCodes ?? disagreementReasons); setEditorialNote(result.currentRun?.blindReview?.note ?? editorialNote); setNotice('Editorial calibration notes saved.'); } catch(e:any){setNotice(e.message)} finally{setBusy('')} }
  async function saveVerdict(event:React.FormEvent) { event.preventDefault(); if(!currentRun?.runId||run?.runId!==currentRun.runId||!verdict)return; setBusy('verdict'); setNotice(''); try { const approved=verdict==='approved'; const operatorBoardRequired=currentRun.blindReview?.status==='unavailable'; const useRescueBoard=approved&&(operatorBoardRequired||rescuePreferred); const result=await api({action:'verdict',actorId,vibeKey,runId:currentRun.runId,verdict,notes,vibeConfirmed:approved&&vibeConfirmed,publishableConfirmed:approved&&publishableConfirmed,rescuePreferred:useRescueBoard,rescueReceiptId:useRescueBoard?preferredRescueReceiptId:undefined}); applyRefresh(result); const next=result.currentRun ?? currentRun; const preference=next?.operatorVerdict?.rescuePreference; const publicationSource=next?.operatorVerdict?.publicationSource; setRun(next); setCurrentRun(next); setVerdict(result.verdict ?? verdict); setNotes(result.notes ?? notes); setRescuePreferred(preference?.preferred === true); setPreferredRescueReceiptId(preference?.rescueReceiptId ?? ''); setNotice(approved?(publicationSource?.type==='operator_rescue'?'Exact nine-card retained-evidence board approved for publication with both human confirmations.':preference?.preferred?'Curator result approved as publishable. Your separate rescue preference was recorded.':'Curator result approved as publishable with both human confirmations.'):'Verdict saved to the curation ledger.'); } catch(e:any){setNotice(e.message)} finally{setBusy('')} }
  async function publishBackfill(event:React.FormEvent) { event.preventDefault(); if(!currentRun?.runId||run?.runId!==currentRun.runId||!backfillDate)return; setBusy('backfill'); setNotice(''); try { if(!await requireCurrentPublicationApproval())return; const receiptId=run?.operatorVerdict?.publicationSource?.type==='operator_rescue'?run.operatorVerdict.publicationSource.rescueReceiptId:preferredRescueReceiptId; const result=await api({action:'publish_backfill',actorId,vibeKey,runId:currentRun.runId,rescueReceiptId:receiptId,date:backfillDate}); setNotice(result.backfill?.status==='already_published'?`The ${backfillDate} edition was already published with this exact board.`:`The approved board is now published as the ${backfillDate} Daily Drop edition.`); } catch(e:any){setNotice(e.message)} finally{setBusy('')} }
  async function checkPublicPreflightPreview() {
    const idx = pairing?.vibeIdx;
    if (!actorId || typeof idx !== 'number' || !Number.isInteger(idx)) return;
    const selection = previewSelectionToken.current;
    setBusy('check-preview');
    setPreviewStatus('Checking the live public preview…');
    const state = await fetchPublicPreviewState(actorId, idx);
    if (selection !== previewSelectionToken.current) return;
    setPackHealthRefresh(current=>current+1);
    setPreviewStatus(state === 'live' ? 'Live public preview confirmed: exactly three cards.'
      : state === 'unpublished' ? 'No public three-card preview is live for this pairing.'
        : 'The public preview could not be verified right now. No publication was attempted.');
    setBusy('');
  }
  async function checkAllApprovedCards() {
    const idx=pairing?.vibeIdx;
    if(!actorId||!Number.isInteger(idx)||!currentRun?.runId)return;
    const selection=previewSelectionToken.current;
    const controller=new AbortController();
    cardHealthAbort.current?.abort();
    cardHealthAbort.current=controller;
    setCardHealth({});
    setCardHealthBusy(true);
    let boardHash='';
    try {
      await Promise.all(Array.from({length:3},async(_,worker)=>{
        for(let position=worker;position<9;position+=3) {
          if(controller.signal.aborted)return;
          let result:'healthy'|'unavailable'|'error'='error';
          try {
            const query=new URLSearchParams({actorId,vibeIdx:String(idx),position:String(position)});
            const response=await fetch(`/.netlify/functions/preflight-preview-card-health?${query}`,{
              credentials:'same-origin',cache:'no-store',signal:controller.signal,
            });
            const body=await response.json();
            if(response.ok&&body.actorId===actorId&&body.vibeIdx===idx&&body.position===position
              && body.runId===currentRun.runId&&typeof body.boardHash==='string'
              && (body.status==='healthy'||body.status==='unavailable')) {
              if(!boardHash)boardHash=body.boardHash;
              if(boardHash===body.boardHash)result=body.status;
            }
          } catch { /* The individual check stays unknown, never healthy. */ }
          if(selection!==previewSelectionToken.current||controller.signal.aborted)return;
          setCardHealth(current=>({...current,[position]:result}));
        }
      }));
    } finally {
      if(selection===previewSelectionToken.current&&!controller.signal.aborted)setCardHealthBusy(false);
    }
  }
  async function publishPublicPreflightPreview() {
    const customCopy = editorialCopy.trim();
    const approvedVerdict = pairing?.verdict === 'approved' || pairing?.verdict === 'approved_override';
    if (!actorId || !Number.isInteger(pairing?.vibeIdx) || !approvedVerdict || pairing?.eligible !== true
      || (!builtInPreviewCopy && customCopy.length < 40)) return;
    const selection = previewSelectionToken.current;
    setBusy('public-preview');
    setNotice('');
    setPreviewStatus('Publishing the approved three-card preview…');
    try {
      if(!await requireCurrentPublicationApproval()) {
        if(selection===previewSelectionToken.current)setPreviewStatus('Publication paused: current release approval must be verified and valid.');
        return;
      }
      const response = await fetch('/.netlify/functions/publish-preflight-preview', {
        method: 'POST',
        mode: 'same-origin',
        credentials: 'include',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actorId,
          vibeIdx: pairing.vibeIdx,
          ...(customCopy ? { editorialCopy: customCopy } : {}),
        }),
      });
      const result = await response.json().catch(() => null);
      if (selection !== previewSelectionToken.current) return;
      if (!response.ok) {
        const failedCard = Number.isInteger(result?.cardPosition) && result.cardPosition >= 1 && result.cardPosition <= 3
          ? `card ${result.cardPosition}` : 'a preview card';
        const safeFailure = result?.reasonCode === 'source_image_unavailable'
          ? `The approved source image for ${failedCard} could not be copied safely. Review the current board before retrying.`
          : result?.reasonCode === 'media_registration_unavailable'
            ? `The public media service could not store ${failedCard}. The preview was not published.`
            : result?.reasonCode === 'approval_read_unavailable'
              ? 'The current approval could not be read. The preview was not published.'
              : result?.reasonCode === 'receipt_storage_unavailable'
                ? 'Preview storage is unavailable. The preview was not published.'
                : result?.reasonCode === 'preview_receipt_invalid'
                  ? 'The public preview receipt could not be verified. Do not treat it as published.'
            : null;
        throw new Error(safeFailure || result?.error || (result?.status === 'not-approved'
          ? 'This pairing no longer has a current preflight approval.'
          : `The public preflight preview could not be published (HTTP ${response.status}).`));
      }
      if (result?.status !== 'published'
        || result.preview?.kind !== 'vibe-atlas-preflight-three-card-preview'
        || !Array.isArray(result.preview.cards)
        || result.preview.cards.length !== 3
        || typeof result.preview.vibe?.copy !== 'string'
        || !result.preview.vibe.copy.trim()) {
        throw new Error('The publish endpoint returned an invalid preview receipt.');
      }
      const state = await fetchPublicPreviewState(actorId, pairing.vibeIdx);
      if (selection !== previewSelectionToken.current) return;
      setPackHealthRefresh(current=>current+1);
      const confirmation = state === 'live'
        ? `Live public preview confirmed: three cards for ${actor?.canonicalName || actorId} · ${text(pairing.labels)}.`
        : state === 'unpublished'
          ? 'The publish request returned success, but the public preview is still unpublished. Do not treat it as live.'
          : 'The publish request returned success, but the public preview could not be verified. Check the live preview again.';
      setPreviewStatus(confirmation);
      setNotice(confirmation);
    } catch (error) {
      if (selection !== previewSelectionToken.current) return;
      setPackHealthRefresh(current=>current+1);
      const message = error instanceof Error ? error.message : 'The public preflight preview could not be published.';
      setPreviewStatus(message);
      setNotice(message);
    } finally {
      if (selection === previewSelectionToken.current) setBusy('');
    }
  }
  async function saveCandidateFlag(candidateId:string,flagged:boolean,intent='pin',reasons:string[]=[] ) { if(!currentRun?.runId||run?.runId!==currentRun.runId)return; setBusy(`flag:${candidateId}`); setNotice(''); try { const result=await api({action:'flag_candidate',actorId,vibeKey,runId:currentRun.runId,candidateId,flagged,intent,reasons}); applyRefresh(result); const next=result.currentRun ?? currentRun; setRun(next); setCurrentRun(next); setPriorRuns(result.priorRuns ?? priorRuns); setNotice(flagged?'Image-level editorial intent saved. Safety gates still apply.':'Image annotation removed from the requested grid review.'); } catch(e:any){setNotice(e.message)} finally{setBusy('')} }
  async function saveCandidateMisprint(candidate:AnyRecord,reason:MisprintReason,actualIdentity:string,note:string) {
    if(!currentRun?.runId||run?.runId!==currentRun.runId||!actor||!pairing)return;
    setBusy(`misprint:${candidate.candidateId}`); setNotice('');
    let correctionSaved=false;
    try {
      const result=await api({action:'mark_misprint',actorId,vibeKey,runId:currentRun.runId,candidateId:candidate.candidateId,reason,actualIdentity,note});
      correctionSaved=true;
      applyRefresh(result);
      const next=result.currentRun ?? currentRun;
      setRun(next);
      setCurrentRun(next);
      setPriorRuns(result.priorRuns ?? priorRuns);
      const definition=MISPRINT_REASONS.find(item=>item.value===reason);
      const receipt=result.misprint;
      const imageUrl=String(candidate.thumbnail||'');
      if(!imageUrl||!definition||!receipt?.receiptId)throw new Error('The correction was recorded, but the collectible snapshot was incomplete.');
      const card:CardRecord={
        imageUrl,
        thumbnailUrl:imageUrl,
        actor:actor.canonicalName,
        actorEn:actor.romanizedName||actor.canonicalName,
        vibe:pairing.labels?.[0]||pairing.vibeKey,
        vibeEn:pairing.labels?.[1]||pairing.labels?.[0]||pairing.vibeKey,
        vibeEmoji:pairing.emoji||'🖨️',
        capturedDate:new Date().toISOString().slice(0,10),
        savedAt:receipt.markedAt,
        resultId:candidate.candidateId,
        sourceUrl:candidate.link,
        title:candidate.title,
        publisher:candidate.source,
        searchQuery:candidate.query,
        sourceRoute:`${PUBLIC_ROUTE_PATHS.vibeAtlas}?admin=true`,
        collectionScope:'vibe-atlas',
      };
      await dbSaveCard({...card,misprint:createMisprint(card,{reason,label:receipt.label||definition.label,learningScope:receipt.correctionScope||definition.scope,calibrationStatus:result.calibrationStatus||'applied',unexpectedImageIdentity:receipt.actualIdentity||undefined,note:receipt.note||undefined,imageDigest:candidate.imageDigest,sourceRunId:receipt.sourceRunId||currentRun.runId,correctionReceiptId:receipt.receiptId},new Date(receipt.markedAt))});
      schedulePublicCollectionSync();
      setNotice(`${receipt.label||definition.label} preserved in Misprints. The candidate is removed from active curation; Legendary remains a separate promotion.`);
    } catch(e:any){
      setNotice(correctionSaved?`Curator correction saved, but the collectible could not be added to Collection: ${e.message}`:e.message);
    } finally{setBusy('')}
  }
  async function saveVisualJudgment(judgmentToken:string,classification:string) {
    if(!currentRun?.runId||run?.runId!==currentRun.runId||visualJudgmentsInFlight.current.has(judgmentToken))return;
    const submittedRunId=currentRun.runId;
    visualJudgmentsInFlight.current.add(judgmentToken);
    setBusy(`visual-judgment:${judgmentToken}`); setNotice('');
    try {
      const result=await api({action:'record_visual_judgment',actorId,vibeKey,runId:submittedRunId,judgmentToken,classification});
      applyRefresh(result);
      const next=result.currentRun ?? currentRun;
      setRun(next); setCurrentRun(next); setPriorRuns(result.priorRuns ?? priorRuns);
      setNotice('Blind image judgment saved as a separate immutable receipt. Production scoring is unchanged.');
    } catch(e:any) {
      const repair=e?.payload;
      if(repair?.receiptSaved===true&&repair?.repairAction==='repair_visual_judgment_index'&&repair?.runId===submittedRunId&&repair?.receiptId) {
        try {
          await api({action:'repair_visual_judgment_index',actorId,vibeKey,runId:repair.runId,receiptId:repair.receiptId});
          const refreshed=await api(undefined,{actorId,vibeKey});
          applyRefresh(refreshed);
          const next=refreshed.currentRun ?? currentRun;
          setRun(next); setCurrentRun(next); setPriorRuns(refreshed.priorRuns ?? priorRuns);
          setNotice('Blind image judgment saved and its receipt index repaired. Production scoring is unchanged.');
        } catch(repairError:any) {
          setNotice(`The image judgment was saved, but its receipt index still needs repair: ${repairError.message}`);
        }
      } else if(e?.status===409&&e?.message==='This judgment is not for the current audit run. Refresh and try again.') {
        try {
          const refreshed=await api(undefined,{actorId,vibeKey});
          applyRefresh(refreshed);
          const next=refreshed.currentRun ?? null;
          setCurrentRun(next);
          setRun(next);
          setPriorRuns(refreshed.priorRuns ?? []);
          setHandoffReadOnly(false);
          clearHandoff();
          setNotice(next?.runId && next.runId!==submittedRunId
            ? 'A newer audit became current. No judgment was saved for the previous run. Review the current images and choose again; nothing was approved.'
            : 'The server rejected this judgment as not current (409). No receipt was saved. The latest audit could not be confirmed as a different run; refresh the page before trying again.');
        } catch {
          setNotice('The server rejected this judgment as not current (409). No receipt was saved. Could not reload the current audit; refresh the page before trying again.');
        }
      } else {
        setNotice('The image judgment was not saved. The same image remains ready—retry your choice.');
      }
    } finally {
      visualJudgmentsInFlight.current.delete(judgmentToken);
      setBusy('');
    }
  }
  async function saveRescueBoard(candidateIds:string[]) {
    if(!currentRun?.runId||run?.runId!==currentRun.runId)return;
    setBusy('rescue-board'); setNotice('');
    let receiptId='';
    try {
      const result=await api({action:'save_rescue_board',actorId,vibeKey,runId:currentRun.runId,candidateIds});
      applyRefresh(result);
      const next=result.currentRun ?? currentRun;
      receiptId=next?.editorialFeedback?.operatorRescueBoard?.receiptId ?? '';
      if(!receiptId)throw new Error('The rescue receipt was saved, but its Collection identity did not load. Refresh and retry the Collection save.');
      setRun(next);
      setCurrentRun(next);
      setPriorRuns(result.priorRuns ?? priorRuns);
      if(!preferredRescueReceiptId)setPreferredRescueReceiptId(receiptId);
      setNotice(await saveRescueReceiptToCollection(currentRun.runId,receiptId));
      requestAnimationFrame(()=>document.getElementById('actor-audit-approval')?.scrollIntoView({behavior:'smooth',block:'start'}));
    } catch(e:any){
      setNotice(receiptId
        ? `Rescue receipt saved, but Collection save failed: ${e.message} Use “Retry Collection save” on the saved record.`
        : e.message);
    } finally{setBusy('')}
  }
  async function markRescueCalibration(receiptId:string) {
    if(!run?.runId)return;
    setBusy(`calibration:${receiptId}`); setNotice('');
    try {
      const selectedRunId=run.runId;
      const result=await api({action:'mark_rescue_calibration',actorId,vibeKey,runId:selectedRunId,receiptId});
      applyRefresh(result);
      const nextCurrent=result.currentRun ?? currentRun;
      const nextPrior=result.priorRuns ?? priorRuns;
      setCurrentRun(nextCurrent);
      setPriorRuns(nextPrior);
      setRun(selectedRunId===nextCurrent?.runId?nextCurrent:nextPrior.find((item:Run)=>item.runId===selectedRunId)??run);
      setNotice('Rescue board confirmed as calibration evidence. A fresh audit must reproduce its signals beyond these exact nine before approval.');
    } catch(e:any){setNotice(e.message)} finally{setBusy('')}
  }
  async function approveCalibration(adjustmentType:string,signalFamily:string,direction:string,signalValues:string[]) {
    setBusy('calibration-approval'); setNotice('');
    try {
      const result=await api({action:'approve_rescue_calibration',actorId,vibeKey,adjustmentType,signalFamily,direction,signalValues});
      applyRefresh(result); setCalibrationProfile(result.calibrationProfile??null);
      setNotice('Production calibration approved with an immutable aggregate-evidence receipt. Only the selected adjustment will apply to fresh audits.');
    } catch(e:any){setNotice(e.message)} finally{setBusy('')}
  }
  async function revokeCalibrationApproval(approvalId:string,reason:string) {
    setBusy('calibration-revocation'); setNotice('');
    try {
      const result=await api({action:'revoke_rescue_calibration_approval',actorId,vibeKey,approvalId,reason});
      applyRefresh(result); setCalibrationProfile(result.calibrationProfile??null);
      setNotice('Production calibration revoked. Evidence remains in the audit ledger, but no adjustment will apply to future audits.');
      return true;
    } catch(e:any){setNotice(e.message);return false} finally{setBusy('')}
  }
  async function retireRescueCalibration(receiptId:string,reason:string) {
    setBusy(`retirement:${receiptId}`); setNotice('');
    try {
      const selectedRunId=run?.runId;
      const result=await api({action:'retire_rescue_calibration',actorId,vibeKey,receiptId,reason});
      applyRefresh(result);
      const nextCurrent=result.currentRun ?? currentRun;
      const nextPrior=result.priorRuns ?? priorRuns;
      setCurrentRun(nextCurrent);
      setPriorRuns(nextPrior);
      setRun(selectedRunId===nextCurrent?.runId?nextCurrent:nextPrior.find((item:Run)=>item.runId===selectedRunId)??run);
      setNotice('Calibration evidence retired with an immutable reason receipt. A fresh audit is required for the new active evidence set.');
      return true;
    } catch(e:any){setNotice(e.message);return false} finally{setBusy('')}
  }
  async function retireRescueSignal(receiptId:string,signalFamily:string,signalValue:string,reason:string) {
    const busyKey=`signal-retirement:${receiptId}:${signalFamily}:${signalValue}`;
    setBusy(busyKey); setNotice('');
    try {
      const selectedRunId=run?.runId;
      const result=await api({action:'retire_rescue_signal',actorId,vibeKey,receiptId,signalFamily,signalValue,reason});
      applyRefresh(result);
      const nextCurrent=result.currentRun ?? currentRun;
      const nextPrior=result.priorRuns ?? priorRuns;
      setCurrentRun(nextCurrent);
      setPriorRuns(nextPrior);
      setRun(selectedRunId===nextCurrent?.runId?nextCurrent:nextPrior.find((item:Run)=>item.runId===selectedRunId)??run);
      setNotice('Signal retired with an immutable receipt. Future curation will ignore that signal and a fresh audit is required.');
      return true;
    } catch(e:any){setNotice(e.message);return false} finally{setBusy('')}
  }
  async function excludeBlindCalibrationItem(receiptId:string,judgmentReceiptId:string,reason:string) {
    setBusy(`blind-exclusion:${judgmentReceiptId}`); setNotice('');
    try {
      const sourceRunId=(calibrationProfile?.evidenceLedger??[]).find((item:AnyRecord)=>item.sourceRescueReceiptId===receiptId)?.sourceRunId;
      const result=await api({action:'exclude_blind_calibration_item',actorId,vibeKey,receiptId,runId:sourceRunId,judgmentReceiptId,reason});
      applyRefresh(result);
      setNotice('Blind-review example excluded by an immutable receipt. Aggregate support and approval authority were recomputed; the original audit and judgment remain unchanged.');
      return true;
    } catch(e:any){setNotice(e.message);return false} finally{setBusy('')}
  }
  async function saveRescueReceiptToCollection(runId:string,receiptId:string) {
    const result=await api({action:'export_rescue_board',actorId,vibeKey,runId,receiptId});
    const grid=collectionGridFromRescueExport(result.rescueExport);
    await dbSaveGrid(grid);
    const mediaResult=await persistGridImagesToMedia(grid);
    const session=await getPublicSession();
    if(session) {
      try {
        await syncPublicGrid(session,grid.id);
      } catch(error:any) {
        const mediaNotice=mediaResult.failures.length
          ? ` ${mediaResult.failures.length} image${mediaResult.failures.length===1?'':'s'} still depend${mediaResult.failures.length===1?'s':''} on remote sources: ${mediaResult.failures.map(item=>item.title||`position ${item.gridPosition+1}`).join(', ')}.`
          : '';
        return `Rescue board saved to this device, but account sync failed: ${error?.message || 'retry from this saved record.'}${mediaNotice}`;
      }
    }
    const mediaNotice=mediaResult.failures.length
      ? ` ${mediaResult.failures.length} image${mediaResult.failures.length===1?'':'s'} still depend${mediaResult.failures.length===1?'s':''} on remote sources: ${mediaResult.failures.map(item=>item.title||`position ${item.gridPosition+1}`).join(', ')}.`
      : ' All nine images are backed by durable MEDIA delivery URLs.';
    return session
      ? `Rescue board saved and synced to Collection.${mediaNotice}`
      : `Rescue board saved to this device’s Collection.${mediaNotice}`;
  }
  async function exportRescueBoard(receiptId:string) {
    if(!currentRun?.runId||run?.runId!==currentRun.runId)return;
    setBusy('export-rescue-board'); setNotice('');
    try {
      setNotice(await saveRescueReceiptToCollection(currentRun.runId,receiptId));
    } catch(e:any){setNotice(`Collection save failed: ${e.message} Retry from this saved record.`)} finally{setBusy('')}
  }
  async function downloadCalibrationExport() {
    setBusy('calibration-export'); setNotice('');
    try {
      const query = new URLSearchParams({ export:'calibration', from:auditFrom, to:auditTo });
      const response = await fetch(`/.netlify/functions/actor-audits?${query.toString()}`, {
        method:'GET',
        credentials:'include',
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error || 'Editorial packet download failed. Check your connection and retry.');
      }
      const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
      if (!contentType.includes('application/json') && !contentType.includes('+json')) {
        throw new Error('Editorial packet response was not valid JSON. Retry the download.');
      }
      let packet:any;
      try {
        packet = await response.clone().json();
      } catch {
        throw new Error('Editorial packet response was not valid JSON. Retry the download.');
      }
      if (
        !packet
        || typeof packet !== 'object'
        || Array.isArray(packet)
        || packet.schemaVersion !== 1
        || packet.exportMetadata?.readOnly !== true
        || packet.exportMetadata?.type !== 'date-bounded-curation-calibration-audit'
        || typeof packet.exportMetadata?.dateRange?.from !== 'string'
        || typeof packet.exportMetadata?.dateRange?.to !== 'string'
        || !Array.isArray(packet.runs)
      ) {
        throw new Error('Editorial packet response did not contain the expected review data. Retry the download.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `actor-calibration-${auditFrom}-${auditTo}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setNotice('Read-only cross-audit editorial review, retained evidence, and publication receipts downloaded. No audit was rerun or changed.');
    } catch(e:any) {
      setNotice(e instanceof Error && !(e instanceof TypeError) && e.message
        ? e.message
        : 'Editorial packet download failed. Check your connection and retry.');
    } finally { setBusy(''); }
  }
  async function selectRetainedRun(selected:Run) {
    if(!selected.runId)return;
    auditHistoryRequest.current?.abort();
    const controller=new AbortController();
    auditHistoryRequest.current=controller;
    const selection=auditHistorySelection.current+1;
    auditHistorySelection.current=selection;
    setBusy('retained-run'); setNotice('');
    try {
      const result=await api(undefined,{actorId,vibeKey,runId:selected.runId},controller.signal);
      if(selection!==auditHistorySelection.current)return;
      const detailed=(result.run??result.currentRun) as Run|undefined;
      if(!detailed?.runId)throw new Error('The selected audit run did not load. Retry the history selection.');
      setRun(detailed);
      setHandoffReadOnly(false);
      clearHandoff();
      if(detailed.runId===currentRun?.runId){
        setCurrentRun(detailed);
        setDisagreementReasons(detailed.blindReview?.reasonCodes??[]);
        setEditorialNote(detailed.blindReview?.note??'');
      } else {
        setPriorRuns(items=>items.map(item=>item.runId===detailed.runId?detailed:item));
      }
    } catch(e:any) {
      if(e?.name!=='AbortError'&&selection===auditHistorySelection.current)setNotice(
        e?.status
          ? e.message
          : 'Audit history lost its connection. The evidence currently on screen is safe and unchanged. Retry the history selection when the connection returns; retrying only reads the selected audit.',
      );
    } finally {
      if(auditHistoryRequest.current===controller)auditHistoryRequest.current=null;
      if(selection===auditHistorySelection.current)setBusy('');
    }
  }
  const selectedIsCurrent = Boolean(!handoffReadOnly && run?.runId && currentRun?.runId === run.runId);
  const review = run?.blindReview;
  const disagreementNeedsReasons = Boolean(review?.choice && review.agreement !== true && !review.reasonCodes?.length);
  const savedRescueBoards = (currentRun?.editorialFeedback?.operatorRescueBoards ?? EMPTY_RECORDS) as AnyRecord[];
  const operatorPublication = run?.operatorVerdict?.publicationSource?.type === 'operator_rescue';
  const singleCuratedBoardAvailable = review?.status === 'unavailable' && [
    run?.strongestEvent,
    run?.strongestCompiled,
  ].filter((board:any)=>Array.isArray(board?.candidates)&&board.candidates.length>=9).length===1;
  const operatorBoardCandidate = review?.status === 'unavailable' && savedRescueBoards.length > 0;
  const requiresFreshAudit = Boolean(run?.auditContract?.isLegacy) || (selectedIsCurrent && pairing?.auditState === 'calibration_reaudit_required' && !operatorPublication && !operatorBoardCandidate);
  const currentRunIsLegacy = Boolean(currentRun?.auditContract?.isLegacy);
  const verdictAvailable = selectedIsCurrent && !requiresFreshAudit && (review?.status === 'unavailable' || (review?.choice && !disagreementNeedsReasons));
  const operatorBoardRequired = review?.status === 'unavailable' && !singleCuratedBoardAvailable;
  const verdictOptions = operatorBoardRequired
    ? VERDICTS.filter(value=>value!=='approved_override'&&(value!=='approved'||savedRescueBoards.length>0))
    : VERDICTS;
  const finalizedPreference = run?.operatorVerdict?.rescuePreference;
  const queryContractChanges = visibleCacheDiagnostic?.queryContract?.changes;
  const hasStructuredQueryContractChanges = Array.isArray(queryContractChanges?.added)
    && Array.isArray(queryContractChanges?.removed)
    && Array.isArray(queryContractChanges?.reordered);
  const queryChangeSummaryAvailable = visibleCacheDiagnostic?.queryContract?.changeSummaryAvailability === 'available'
    || (
      visibleCacheDiagnostic?.queryContract?.changeSummaryAvailability === undefined
      && hasStructuredQueryContractChanges
    );
  if(loading) return <div className={styles.empty}>Loading actor evidence desk…</div>;
  return <section className={styles.lab} aria-labelledby="actor-preflight-title">
    {!readinessVerified&&actorId&&vibeKey&&<p role="status">{readinessCheck.key===readinessKey&&readinessCheck.status==='unavailable'?'Current release approval unavailable. Publication is paused; focus this window again to retry.':'Checking current release approval…'}</p>}
    <header className={styles.masthead}><div><p className={styles.eyebrow}>Fandom Vibes / private calibration</p><h3 id="actor-preflight-title">Actor preflight lab</h3><p>Calibrate actor × Vibe Pack pairings against bounded evidence before they enter the Daily Drop rotation.</p></div><div className={styles.runbook}><span>Operator boundary</span><strong>One pairing at a time</strong><span>Every decision leaves a receipt.</span></div></header>
    {actor&&<section className={styles.packHealth} aria-label={`Public pack health for ${actor.romanizedName || actor.canonicalName}`}>
      <div className={styles.packHealthHead}><div><p className={styles.eyebrow}>Pack health / {actor.romanizedName || actor.canonicalName}</p><h4>Approval and stable public teasers</h4><p>Published three-card teasers use public MEDIA independently of future searches. They do not replace the Daily Drop grid or approve unreviewed fallback images. Select a pack to review its board and publish.</p></div><button type="button" className={styles.buttonSecondary} disabled={packHealthLoading} onClick={()=>setPackHealthRefresh(current=>current+1)}>{packHealthLoading?'Checking…':'Refresh pack health'}</button></div>
      <div className={styles.packHealthList}>{(actor.pairings || []).map(item=>{
        const approved=(item.verdict==='approved'||item.verdict==='approved_override')&&item.eligible===true&&(item.vibeKey!==vibeKey||readinessVerified);
        const state=packPreviewStates[item.vibeKey];
        const attempt=packAttempts[item.vibeIdx];
        const failure=state==='unpublished'&&attempt?.status==='failed'
          ? attempt.reasonCode==='source_image_unavailable'&&attempt.cardPosition
            ? `Last publish failed: approved card ${attempt.cardPosition} source unavailable`
            : attempt.reasonCode==='media_registration_unavailable'&&attempt.cardPosition
              ? `Last publish failed: card ${attempt.cardPosition} MEDIA registration unavailable`
              : 'Last publish attempt failed; open this pairing to review'
          : '';
        return <button type="button" key={item.vibeKey} className={styles.packHealthRow} data-selected={vibeKey===item.vibeKey} aria-label={`Open pack review ${item.vibeIdx+1}`} aria-describedby={`pack-health-label-${item.vibeKey}`} onClick={()=>setVibeKey(item.vibeKey)}>
          <strong id={`pack-health-label-${item.vibeKey}`}>{text(item.labels)}</strong><span>{approved?'Current release approval valid':item.currentReviewRequirement?'Current review required':item.auditState==='needs_reapproval'?'Fresh review required':'Editorial review needed'}</span>{item.currentReviewRequirement&&<small>{item.currentReviewRequirement.message}</small>}<span data-state={state || 'checking'}>{state==='live'?'Stable MEDIA teaser live':state==='unpublished'?'No public teaser':state==='unavailable'?'Public check unavailable':'Checking public teaser…'}</span>{failure&&<span className={styles.packHealthFailure}>{failure}{attempt.attemptedAt?` · ${date(attempt.attemptedAt)}`:''}</span>}
        </button>;
      })}</div>{packAttemptsUnavailable&&<p className={styles.packHealthWarning}>Publication attempt history is unavailable; public teaser status is shown separately.</p>}
    </section>}
    {notice&&<div className={styles.error} role="status">{notice}</div>}
    {!actors.length&&<button type="button" className={styles.buttonSecondary} onClick={()=>setReloadActors(count=>count+1)}>Retry actor register</button>}
    <section className={styles.panel} aria-label="Read-only calibration export"><div className={styles.detailHead}><div><p className={styles.eyebrow}>Operator diagnostics</p><h4>Cross-audit proxy review</h4><p>Download an editorial packet that compares complete, minimum-sample human-versus-proxy reviews across actors and Vibe pairings. Incomplete runs and judgment exceptions stay explicit but never enter rates.</p></div></div><div className={styles.controls}><label className={styles.label}>From<input className={styles.input} type="date" value={auditFrom} max={auditTo} onChange={event=>setAuditFrom(event.target.value)} /></label><label className={styles.label}>To<input className={styles.input} type="date" value={auditTo} min={auditFrom} onChange={event=>setAuditTo(event.target.value)} /></label><button type="button" className={styles.buttonSecondary} disabled={busy==='calibration-export'||!auditFrom||!auditTo} onClick={()=>void downloadCalibrationExport()}>{busy==='calibration-export'?'Preparing packet…':'Download editorial review packet'}</button><small>Repeated transitions require two included audits · stored evidence only · no ranking, eligibility, scoring, or publication changes</small></div></section>
    <div className={`${styles.workspace} ${railOpen ? '' : styles.workspaceCollapsed}`}>
      <aside className={styles.rail} aria-label="Actor selector"><button className={styles.railToggle} type="button" aria-expanded={railOpen} aria-label={railOpen ? 'Collapse actor register' : 'Expand actor register'} onClick={()=>setRailOpen(open=>!open)}>{railOpen ? '‹' : '›'}</button><div className={styles.railHead}><strong>Actor register</strong><span>{actors.length} profiles · profile versions retained</span></div><div className={styles.actorList}>{actors.map(item=><button className={styles.actorButton} data-selected={item.actorId===actorId} key={item.actorId} onClick={()=>{clearHandoff();setActorId(item.actorId);setVibeKey(item.pairings?.[0]?.vibeKey??'')}}><strong>{item.canonicalName}</strong><small>{item.romanizedName ?? item.actorId} · v{item.profileVersion ?? '—'}</small></button>)}</div></aside>
       <main className={styles.detail}>{!actor?<div className={styles.empty}>No actor profiles returned.</div>:<><section className={`${styles.panel} ${styles.detailPanel}`}><div className={styles.detailHead}><div><p className={styles.eyebrow}>Selected profile</p><h4>{actor.canonicalName}</h4><p>{actor.romanizedName} · aliases: {text(actor.aliases)}</p></div><span className={styles.muted}>Profile v{actor.profileVersion ?? '—'}</span></div><div className={styles.pairingStrip}>{(actor.pairings??[]).map(item=><button className={styles.pairing} data-selected={item.vibeKey===vibeKey} key={item.vibeKey} onClick={()=>{clearHandoff();setVibeKey(item.vibeKey)}}><strong>{text(item.labels) || item.vibeKey}</strong><span className={styles.state} data-state={item.auditState}>{item.auditState==='needs_reapproval' ? 'Needs reapproval' : item.auditState==='calibration_reaudit_required' ? 'Calibration reaudit required' : item.currentReviewRequirement ? 'Current approval required' : item.verdict ?? item.auditState ?? 'unreviewed'}</span><small>{item.queryCount ?? 0} queries · {date(item.lastRunAt)}</small></button>)}</div><div className={styles.controls}><button className={`${styles.buttonPrimary} ${currentRunIsLegacy?styles.freshAuditButton:''}`} disabled={!vibeKey||!!busy} onClick={()=>void startAudit(scope)}>{busy ? 'Running evidence pass…' : currentRunIsLegacy ? 'Run fresh audit' : 'Run audit'}</button><select className={styles.select} value={scope} onChange={e=>setScope(e.target.value)} aria-label="Audit scope"><option value="representative">Representative scope</option><option value="full">Full scope</option></select><span className={styles.status}>{pairing?.currentReviewRequirement?'Current review required':pairing?.auditState==='blind_review_pending'?'Calibration pending':pairing?.auditState==='calibration_reaudit_required'?'Calibration reaudit required':pairing?.auditState==='needs_reapproval'?'Fresh audit required':pairing?.eligible===true?'Ready to publish':pairing?.eligible===false?'Not eligible for scheduling':'Eligible for review'}</span></div>{pairing?.currentReviewRequirement&&<p className={styles.historicalNotice} role="status">{pairing.currentReviewRequirement.message} Recorded verdict: {pairing.verdict} · {date(pairing.verdictAt)}. This is historical evidence, not current permission to publish.</p>}</section>
          <section className={styles.panel} aria-label="Search cache diagnostic">
            <div className={styles.detailHead}><div><p className={styles.eyebrow}>Read-only search proof</p><h4>Normal vs bypass cache comparison</h4><p>Runs the selected frozen query set once normally and once with cache bypass requested. It does not save an audit or change ranking, scoring, eligibility, curation, or publication.</p></div></div>
             <div className={styles.controls}><button type="button" className={styles.buttonSecondary} disabled={!vibeKey||!!busy} onClick={()=>void runCacheDiagnostic()}>{busy==='cache-diagnostic'?'Comparing cache paths…':visibleCacheDiagnostic?.queryContract?.status==='historical'?'Run new comparison with current queries':visibleCacheDiagnostic?.comparisons?.some((item:AnyRecord)=>item.normalError||item.bypassedError)?'Retry failed searches':'Compare normal vs bypass'}</button><span className={styles.muted}>{scope} scope</span></div>
             {visibleCacheDiagnostic&&<details open><summary>Comparison receipt · {visibleCacheDiagnostic.queryContract?.status==='historical'?'Historical query set':'Current query set'} · {visibleCacheDiagnostic.comparisons?.filter((item:AnyRecord)=>item.normal&&item.bypassed).length ?? 0} of {visibleCacheDiagnostic.comparisons?.length ?? 0} complete</summary>
                {visibleCacheDiagnostic.queryContract?.status==='historical'&&<>
                  <p className={styles.historicalNotice}>This saved proof used an older frozen query set. Its original queries and evidence remain below. Run a new comparison only when current proof is needed.</p>
                  <div className={styles.queryContractChanges} aria-label="Query contract changes">
                    <strong>What changed</strong>
                     {!queryChangeSummaryAvailable
                       ? <p>Change summary unavailable for this older receipt.</p>
                       : <>
                         <p><span>Added</span>{queryContractChanges.added.length?(queryContractChanges.added as AnyRecord[]).map(item=>`${item.currentIndex+1}. ${item.query}`).join(' · '):'None'}</p>
                         <p><span>Removed</span>{queryContractChanges.removed.length?(queryContractChanges.removed as AnyRecord[]).map(item=>`${item.frozenIndex+1}. ${item.query}`).join(' · '):'None'}</p>
                         <p><span>Reordered</span>{queryContractChanges.reordered.length?(queryContractChanges.reordered as AnyRecord[]).map(item=>`${item.query} (${item.frozenIndex+1} → ${item.currentIndex+1})`).join(' · '):'None'}</p>
                       </>}
                  </div>
                </>}
              {(visibleCacheDiagnostic.comparisons??[]).map((item:AnyRecord,index:number)=><div key={`${index}:${item.query}`}>
                <strong>{index+1}. {item.query}</strong>
                {item.normalError&&<p className={styles.error} role="status">Normal request failed: {item.normalError}</p>}
                {item.bypassedError&&<p className={styles.error} role="status">Bypass request failed: {item.bypassedError}</p>}
              </div>)}
              <p className={styles.muted}>Compared {date(visibleCacheDiagnostic.comparedAt)} · saved {date(visibleCacheDiagnostic.savedAt)} · reopening this receipt performs no provider searches</p>
              <pre>{text(visibleCacheDiagnostic)}</pre>
            </details>}
            {hasQueryRepairExperiment(vibeKey)&&vibeKey.startsWith(`${actorId}:`)&&<>
              <div className={styles.controls}><button type="button" className={styles.buttonSecondary} disabled={!!busy} onClick={()=>void runQueryRepairDiagnostic()}>{busy==='query-repair-diagnostic'?'Testing query replacements…':'Test two query replacements'}</button><span className={styles.muted}>Full frozen baseline · normal cache path only</span></div>
              {visibleQueryRepairDiagnostic&&<details open><summary>Query-repair receipt · {visibleQueryRepairDiagnostic.experiments?.filter((item:AnyRecord)=>item.qualifies===true).length??0} of {visibleQueryRepairDiagnostic.experiments?.length??0} replacements qualified</summary>
                {(visibleQueryRepairDiagnostic.experiments??[]).map((item:AnyRecord,index:number)=><div key={`${index}:${item.query}`}>
                  <strong>{item.replaces} → {item.query}</strong>
                  <p className={styles.muted}>Incremental unique: {item.baselineIncrementalUniqueCount??'—'} → {item.replacementIncrementalUniqueCount??'—'} · total unique: {item.baselineUniqueImageIdentityCount??'—'} → {item.replacementUniqueImageIdentityCount??'—'} · {item.qualifies===true?'qualified':item.qualifies===false?'did not qualify':'incomplete'}</p>
                  {item.error&&<p className={styles.error} role="status">{item.error}</p>}
                </div>)}
                <pre>{text(visibleQueryRepairDiagnostic)}</pre>
              </details>}
            </>}
          </section>
          <section className={styles.panel}>
            {calibrationProfile&&<><CalibrationApproval profile={calibrationProfile} busy={busy} onApprove={approveCalibration} onRevoke={revokeCalibrationApproval}/><BlindEvidenceExclusions profile={calibrationProfile} busy={busy} onExclude={excludeBlindCalibrationItem}/><CalibrationProfileSummary profile={calibrationProfile} busy={busy} onRetireCalibration={retireRescueCalibration}/><CalibrationTransferSummary profile={calibrationProfile} busy={busy} onRetireSignal={retireRescueSignal}/></>}
          <div className={styles.grid}>
            <InfoCard title="Identity profile" data={actor} keys={['commonCollisions','representativeWorks','knownContamination','productStockMeanings','trustedSourcePatterns','problematicSourcePatterns']} />
            <RunEvidence
              actorId={actorId}
              vibeIdx={pairing?.vibeIdx}
              run={run}
              currentRun={currentRun}
              priorRuns={priorRuns}
              selectedReadOnly={handoffReadOnly}
              busy={busy}
              disagreementReasons={disagreementReasons}
              editorialNote={editorialNote}
              onChoice={saveBlindChoice}
              onReasonChange={setDisagreementReasons}
              onNoteChange={setEditorialNote}
              onSaveReasons={saveDisagreement}
              onFlag={saveCandidateFlag}
              onMisprint={saveCandidateMisprint}
               onVisualJudgment={saveVisualJudgment}
              onSaveRescue={saveRescueBoard}
              onExportRescue={exportRescueBoard}
              onMarkCalibration={markRescueCalibration}
              onRetireCalibration={retireRescueCalibration}
               initialReceiptId={run?.runId===handoff.runId?handoff.receiptId:''}
               onSelect={selected=>void selectRetainedRun(selected)}
            />
          </div>
          {verdictAvailable ? <form id="actor-audit-approval" className={styles.verdict} onSubmit={saveVerdict}>
            <div className={styles.verdictHeader}><div><p className={styles.eyebrow}>Final publication decision</p><h5>{operatorBoardRequired ? 'Publish this exact rescue board to the Daily Drop' : 'Confirm the selected board for the Daily Drop'}</h5><p>Record the publication decision, then confirm both human judgments for this exact board. These checks do not certify that the algorithm has learned the Vibe Pack; they only authorize this frozen editorial board for publication.</p></div><span className={styles.muted}>{operatorBoardRequired ? 'Your saved nine will publish' : 'Curator board will publish'}</span></div>
            <label className={styles.label}>Publication decision<select className={styles.select} value={verdictOptions.includes(verdict)?verdict:''} onChange={e=>setVerdict(e.target.value)} required><option value="">Choose a decision</option>{verdictOptions.map(value=><option key={value} value={value}>{VERDICT_LABELS[value]}</option>)}</select></label>
            {run?.operatorVerdict?.verdict==='approved'&&<div className={styles.approvalOutcome} data-rescue-preferred={finalizedPreference?.preferred===true}><strong>{run.operatorVerdict?.publicationSource?.type==='operator_rescue'?'Publishable retained-evidence board':'Publishable curator result'}</strong><span>{run.operatorVerdict?.publicationSource?.type==='operator_rescue'?`Exact approved receipt ${String(run.operatorVerdict.publicationSource.rescueReceiptId).slice(0,8)} is the publication board.`:`${run.winner?.mode ? `System winner: ${run.winner.mode}. ` : ''}${finalizedPreference?.preferred?'A rescue board is preferred separately.':'No rescue board preference was recorded.'}`}</span></div>}
            <fieldset className={styles.approvalChecks}><legend>Publication checks — both are required</legend><p>{verdict === 'approved' ? 'Confirm each statement yourself before publishing this exact board.' : 'Choose the publishable decision above to enable these checks.'}</p><label><input type="checkbox" checked={vibeConfirmed} disabled={verdict !== 'approved'} onChange={event=>setVibeConfirmed(event.target.checked)} /> Yes, that’s the Vibe.</label><label><input type="checkbox" checked={publishableConfirmed} disabled={verdict !== 'approved'} onChange={event=>setPublishableConfirmed(event.target.checked)} /> Yes, this is publishable.</label><p>A score or comparative win cannot check these boxes.</p></fieldset>
            {verdict === 'approved' && <fieldset className={styles.preferenceChecks}><legend>{operatorBoardRequired?'Publication board — required':'Separate rescue preference — optional'}</legend>{!operatorBoardRequired&&<label><input type="checkbox" checked={rescuePreferred} disabled={!savedRescueBoards.length||Boolean(run?.operatorVerdict)} onChange={event=>{setRescuePreferred(event.target.checked);if(event.target.checked&&!preferredRescueReceiptId)setPreferredRescueReceiptId(savedRescueBoards[0]?.receiptId??'')}} /> I prefer a saved rescue board.</label>}{(operatorBoardRequired||rescuePreferred)&&<label className={styles.label}>{operatorBoardRequired?'Approved retained-evidence receipt':'Preferred rescue receipt'}<select className={styles.select} value={preferredRescueReceiptId} disabled={Boolean(run?.operatorVerdict)} onChange={event=>setPreferredRescueReceiptId(event.target.value)} required><option value="">Choose a saved board</option>{savedRescueBoards.map((receipt:any)=><option key={receipt.receiptId} value={receipt.receiptId}>{date(receipt.savedAt)} · {String(receipt.receiptId).slice(0,8)}</option>)}</select></label>}<p>{operatorBoardRequired?'Because the curator did not form two boards, this exact saved nine will be the publication board after both human confirmations. It does not approve hidden or future search results.':savedRescueBoards.length?'This records a separate preference; the curator result remains the publication source.':'Save an exact nine-card board first if you want to record a preference.'}</p></fieldset>}
            <label className={styles.label}>Operator notes<textarea className={`${styles.input} ${styles.textarea}`} value={notes} maxLength={2000} onChange={e=>setNotes(e.target.value)} placeholder="What should the next operator know?" /></label>
            <button className={styles.buttonPrimary} disabled={Boolean(busy)||!verdictOptions.includes(verdict)||(verdict==='approved'&&(!vibeConfirmed||!publishableConfirmed||((operatorBoardRequired||rescuePreferred)&&!preferredRescueReceiptId)))}>Save scheduling verdict</button>
           </form> : selectedIsCurrent && requiresFreshAudit ? <p className={styles.historicalNotice}>{pairing?.auditState==='calibration_reaudit_required'?(calibrationProfile?.evidenceCount>0?'The active calibration receipt set changed. Run a fresh audit and reproduce a positive signal on evidence beyond the active saved boards before approval.':'All current calibration evidence is retired. Run a fresh sufficient audit to attest the empty active receipt set before approval.'):'This retained run is invalid under the current profile contract. Run a fresh audit before recording a scheduling verdict.'}</p> : selectedIsCurrent && review?.status === 'pending' ? <p className={styles.historicalNotice}>Make the blind board choice before scheduling this pairing.</p> : selectedIsCurrent && disagreementNeedsReasons ? <p className={styles.historicalNotice}>Capture why you disagreed before scheduling this pairing.</p> : run && !selectedIsCurrent ? <p className={styles.historicalNotice}>This is a frozen historical review. Return to the current run to revise scheduling eligibility.</p> : null}
           {selectedIsCurrent && run?.operatorVerdict?.verdict==='approved' && operatorPublication && pairing?.eligible===true && <form className={styles.backfill} onSubmit={publishBackfill}><div><p className={styles.eyebrow}>Missed-edition backfill</p><h5>Publish this exact approved nine to a past date</h5><p>This is an explicit editorial exception for a blank Daily Drop day. It writes only this approved rescue board to the public archive; it does not alter eligibility or hidden audit evidence.</p></div><label className={styles.label}>Edition date<input className={styles.input} type="date" value={backfillDate} onChange={event=>setBackfillDate(event.target.value)} required /></label><button className={styles.buttonPrimary} disabled={busy==='backfill'||!backfillDate}>{busy==='backfill'?'Publishing backfill…':'Publish approved board as backfill'}</button></form>}
           {selectedIsCurrent && (pairing?.verdict==='approved'||pairing?.verdict==='approved_override') && pairing?.eligible===true && Number.isInteger(pairing.vibeIdx) && <section className={styles.preflightPreviewPublish} aria-label="Public three-card preview publication">
              <div><p className={styles.eyebrow}>Public pack teaser</p><h5>Publish approved three-card preflight preview</h5><p>This publishes only the first three cards from this currently approved pairing as its public teaser. The Daily Drop board is unchanged.</p></div>
              <div className={styles.cardHealth}><div><strong>Approved board image health · all nine</strong><p>Check every currently approved image before choosing a replacement board. This read-only check downloads no public MEDIA and does not change approval. A healthy result only reflects the time of the check.</p></div><button type="button" className={styles.buttonSecondary} disabled={cardHealthBusy} onClick={()=>void checkAllApprovedCards()}>{cardHealthBusy?'Checking images…':'Check all nine images'}</button>
                <div className={styles.cardHealthGrid}>{Array.from({length:9},(_,position)=>{const state=cardHealth[position];return <span key={position} data-state={state||'unchecked'}>Card {position+1}: {state==='healthy'?'source reachable':state==='unavailable'?'source unavailable':state==='error'?'check unavailable':cardHealthBusy?'checking…':'not checked'}</span>})}</div>
              </div>
             {builtInPreviewCopy&&<p className={styles.previewCopyCurrent}><strong>Existing pack copy (used automatically):</strong> {builtInPreviewCopy}</p>}
             <label className={styles.label}>Editorial copy{!builtInPreviewCopy?' (required; at least 40 characters)':' (optional override)'}<textarea className={`${styles.input} ${styles.textarea}`} value={editorialCopy} maxLength={500} minLength={!builtInPreviewCopy?40:undefined} required={!builtInPreviewCopy} onChange={event=>setEditorialCopy(event.target.value)} placeholder={builtInPreviewCopy?'Leave blank to use the existing pack copy.':'Write the editorial context shown with this three-card preview.'} /></label>
             <div className={styles.previewPublishActions}>
               <button type="button" className={styles.buttonPrimary} disabled={Boolean(busy)||(!builtInPreviewCopy&&editorialCopy.trim().length<40)} onClick={()=>void publishPublicPreflightPreview()}>{busy==='public-preview'?'Publishing preview…':'Publish public three-card preview'}</button>
               <button type="button" className={styles.buttonSecondary} disabled={Boolean(busy)} onClick={()=>void checkPublicPreflightPreview()}>{busy==='check-preview'?'Checking live preview…':'Check live preview'}</button>
             </div>
              {!builtInPreviewCopy&&editorialCopy.trim().length<40&&<p role="status">Publication is disabled until you enter at least 40 characters of editorial copy above. This does not mean the approval is missing.</p>}
             {previewStatus&&<div className={styles.previewPublishStatus} role="status" aria-live="polite">{previewStatus}</div>}
           </section>}
        </section></>}</main>
    </div>
  </section>;
};

function CalibrationApproval({profile,busy,onApprove,onRevoke}:{profile:AnyRecord;busy:string;onApprove:(type:string,family:string,direction:string,values:string[])=>Promise<void>;onRevoke:(approvalId:string,reason:string)=>Promise<boolean>}) {
  const [type,setType]=useState('query_ladder'); const [family,setFamily]=useState('sources'); const [direction,setDirection]=useState('positive'); const [values,setValues]=useState<string[]>([]); const [reason,setReason]=useState('');
  const signalFamily=type==='query_ladder'?'queries':family;
  const choices=(profile.reusableSignalDeltas?.[signalFamily]??EMPTY_RECORDS).filter((item:any)=>direction==='positive'?item.delta>=0.15&&item.selectedEvidenceCount>=2:item.delta<=-0.15&&item.omittedEvidenceCount>=2);
  const approval=profile.activeApproval;
  const shownFamily=approval?.adjustment?.signalFamily??signalFamily;
  const shownDirection=approval?.adjustment?.direction??direction;
  const shownValues=approval?.adjustment?.signalValues??values;
  const supportingRuns=[...new Set((profile.signalInventory??EMPTY_RECORDS).filter((item:any)=>shownValues.every((value:string)=>item.directionalSignals?.[shownFamily]?.[shownDirection]?.includes(value))).map((item:any)=>String(item.sourceRunId??'').trim()).filter(Boolean))];
  return <section className={styles.calibrationProfile} aria-label="Production calibration approval"><div><h5>Production calibration approval</h5><p>Evidence receipts are diagnostic until an editor approves one bounded aggregate adjustment. Image load, composite, identity, rights, and anti-anchor gates still run first.</p></div>{approval?<div className={styles.calibrationLedger}><strong>Active approval {String(approval.approvalId).slice(0,8)}</strong><p>{approval.adjustment?.type} · {approval.adjustment?.signalFamily} · {approval.adjustment?.direction} · {text(approval.adjustment?.signalValues)}</p><small>{supportingRuns.length} jointly supporting reviewed audits: {supportingRuns.join(', ')} · {approval.evidenceCount} total evidence receipts · aggregate {String(approval.aggregateEvidenceHash).slice(0,12)} · approved {date(approval.approvedAt)}</small><label className={styles.label}>Revocation reason<textarea className={`${styles.input} ${styles.textarea}`} value={reason} onChange={event=>setReason(event.target.value)} maxLength={1000}/></label><button type="button" className={styles.buttonDanger} disabled={Boolean(busy)||!reason.trim()} onClick={()=>void onRevoke(approval.approvalId,reason)}>Revoke approved adjustment</button></div>:<div className={styles.controls}><p>{profile.reviewedRunCount??0} of {profile.minimumApprovalEvidenceCount??2} required distinct reviewed audits. Approval is available only for exact signals repeated across separate audits.</p><select className={styles.select} value={type} onChange={event=>{setType(event.target.value);setValues([])}}><option value="query_ladder">Query-ladder adjustment</option><option value="class">Class adjustment</option></select>{type==='class'&&<select className={styles.select} value={family} onChange={event=>{setFamily(event.target.value);setValues([])}}><option value="sources">Source class</option><option value="clusters">Visual cluster class</option><option value="composition">Composition class</option></select>}<select className={styles.select} value={direction} onChange={event=>{setDirection(event.target.value);setValues([])}}><option value="positive">Promote</option><option value="negative">Demote</option></select><div className={styles.chips}>{choices.map((item:any)=><label className={styles.chip} key={item.value}><input type="checkbox" checked={values.includes(item.value)} onChange={event=>setValues(event.target.checked?[...values,item.value]:values.filter(value=>value!==item.value))}/>{item.value} · {item.delta>0?'+':''}{item.delta}</label>)}</div>{values.length>0&&<div className={styles.calibrationLedger}><strong>Bounded signal bundle</strong><p>{direction==='positive'?'Promote':'Demote'} exact {signalFamily}: {text(values)}</p><small>Affected reviewed audits: {supportingRuns.length?supportingRuns.join(', '):'bundle does not recur jointly yet'}</small></div>}<button type="button" className={styles.buttonPrimary} disabled={Boolean(busy)||!profile.approvalReady||!values.length||supportingRuns.length<(profile.minimumApprovalEvidenceCount??2)} onClick={()=>void onApprove(type,signalFamily,direction,values)}>Approve bounded production calibration</button></div>}</section>;
}
function InfoCard({title,data,keys}:{title:string;data:AnyRecord;keys:string[]}) { return <article className={`${styles.card} ${styles.cardWide}`}><h5>{title}</h5><div className={styles.grid}>{keys.map(key=><div key={key}><p className={styles.muted}>{key.replace(/[A-Z]/g,m=>` ${m}`).toUpperCase()}</p><div className={styles.chips}>{(Array.isArray(data[key])?data[key]:[data[key]]).filter(Boolean).map((item:any,index:number)=><span className={styles.chip} key={index}>{text(item)}</span>)}</div></div>)}</div></article>; }
function BlindEvidenceExclusions({profile,busy,onExclude}:{profile:AnyRecord;busy:string;onExclude:(receiptId:string,judgmentReceiptId:string,reason:string)=>Promise<boolean>}) {
  const items=(profile.evidenceLedger??EMPTY_RECORDS).flatMap((evidence:any)=>(evidence.blindReviewEvidence?.disagreements??EMPTY_RECORDS).map((item:any)=>({...item,sourceRescueReceiptId:evidence.sourceRescueReceiptId,sourceRunId:evidence.sourceRunId})));
  const excluded=profile.diagnostics?.blindEvidenceExclusions??EMPTY_RECORDS;
  const [selected,setSelected]=useState('');
  const [reason,setReason]=useState('');
  if(!items.length&&!excluded.length)return null;
  return <section className={styles.calibrationProfile} aria-label="Blind-review evidence exclusions"><div><h5>Blind-review examples</h5><p>Exclude one later-discredited judgment without changing its audit or visual-judgment receipt. Aggregate support, joint recurrence, and approval authority are recomputed.</p></div><div className={styles.calibrationLedger}>{items.map((item:any)=>{const key=`${item.sourceRunId}:${item.judgmentReceiptId}`;const receipt=excluded.find((entry:any)=>entry.sourceRunId===item.sourceRunId&&entry.judgmentReceiptId===item.judgmentReceiptId);return <article key={key} data-retired={Boolean(receipt)}><span>Audit {item.sourceRunId} · {item.transition} · {item.direction}</span>{receipt?<small>{receipt.reason} · excluded {date(receipt.excludedAt)} · immutable receipt {String(receipt.exclusionId).slice(0,8)}</small>:<button type="button" className={styles.buttonDanger} disabled={Boolean(busy)} onClick={()=>{setSelected(key);setReason('')}}>Exclude this example</button>}{selected===key&&!receipt&&<form className={styles.retirementForm} onSubmit={async event=>{event.preventDefault();if(!reason.trim())return;const saved=await onExclude(item.sourceRescueReceiptId,item.judgmentReceiptId,reason);if(saved){setSelected('');setReason('')}}}><label className={styles.label}>Why is this example misleading?<textarea className={`${styles.input} ${styles.textarea}`} value={reason} maxLength={1000} required onChange={event=>setReason(event.target.value)}/></label><div className={styles.rescueActions}><button type="submit" className={styles.buttonDanger} disabled={Boolean(busy)||!reason.trim()}>{busy===`blind-exclusion:${item.judgmentReceiptId}`?'Excluding…':'Create exclusion receipt'}</button><button type="button" className={styles.buttonSecondary} disabled={Boolean(busy)} onClick={()=>{setSelected('');setReason('')}}>Cancel</button></div></form>}</article>})}</div></section>;
}
 function CalibrationTransferSummary({profile,busy,onRetireSignal}:{profile:AnyRecord;busy:string;onRetireSignal:(receiptId:string,signalFamily:string,signalValue:string,reason:string)=>Promise<boolean>}) {
   const receipts=profile.transferSummary?.byReceipt??EMPTY_RECORDS;
   const [retiringKey,setRetiringKey]=useState('');
   const [reason,setReason]=useState('');
   if(!receipts.length)return <section className={styles.calibrationProfile} aria-label="Calibration transfer outcomes"><div><h5>Transfer outcomes</h5><p>No fresh calibration transfer attempts have been recorded yet.</p></div></section>;
   return <section className={styles.calibrationProfile} aria-label="Calibration transfer outcomes"><div><h5>Transfer outcomes</h5><p>{profile.transferSummary.attemptCount??0} fresh audit attempt{profile.transferSummary.attemptCount===1?'':'s'} · {profile.transferSummary.transferred??0} transferred · {profile.transferSummary.rejected??0} rejected by a safety gate · {profile.transferSummary.notTransferred??0} did not transfer.</p><p>These counts are append-only diagnostics per rescue receipt and signal. A retirement removes only the selected signal from future curation; the original rescue and outcome receipts remain available.</p></div><div className={styles.calibrationLedger}>{receipts.map((receipt:any)=><article key={receipt.sourceRescueReceiptId}><strong>Receipt {String(receipt.sourceRescueReceiptId).slice(0,8)} · {receipt.status}</strong><p>{receipt.transferred} transferred · {receipt.rejected} rejected · {receipt.notTransferred} not transferred</p><div className={styles.chips}>{(receipt.signalFamilies??[]).map((signal:any)=>{const key=`${receipt.sourceRescueReceiptId}:${signal.signalFamily}:${signal.signalValue}`;return <span className={styles.chip} key={key}>{signal.signalFamily}: {signal.signalValue} · {signal.status} · {signal.attempts} attempt{signal.attempts===1?'':'s'}{signal.retired?' · retired':''}{!signal.retired&&receipt.status!=='retired'&&<button type="button" className={styles.buttonDanger} disabled={Boolean(busy)} onClick={()=>{setRetiringKey(key);setReason('')}}>Retire signal</button>}{retiringKey===key&&!signal.retired&&<form className={styles.retirementForm} onSubmit={async event=>{event.preventDefault();if(!reason.trim())return;const saved=await onRetireSignal(receipt.sourceRescueReceiptId,signal.signalFamily,signal.signalValue,reason);if(saved){setRetiringKey('');setReason('')}}}><label className={styles.label}>Why should future audits ignore this {signal.signalFamily}?<textarea className={`${styles.input} ${styles.textarea}`} value={reason} maxLength={1000} required onChange={event=>setReason(event.target.value)} placeholder="Describe the repeated transfer or rejection problem." /></label><div className={styles.rescueActions}><button type="submit" className={styles.buttonDanger} disabled={Boolean(busy)||!reason.trim()}>{busy===`signal-retirement:${key}`?'Retiring signal…':'Create retirement receipt'}</button><button type="button" className={styles.buttonSecondary} disabled={Boolean(busy)} onClick={()=>{setRetiringKey('');setReason('')}}>Cancel</button></div></form>}</span>})}</div></article>)}</div></section>;
 }
 function CalibrationProfileSummary({profile,busy,onRetireCalibration}:{profile:AnyRecord;busy:string;onRetireCalibration:(receiptId:string,reason:string)=>Promise<boolean>}) {
  const exclusions=profile.diagnostics?.exclusions??EMPTY_RECORDS;
  const evidence=profile.evidenceLedger??EMPTY_RECORDS;
  const [retiringReceiptId,setRetiringReceiptId]=useState<string|null>(null);
  const [retirementReason,setRetirementReason]=useState('');
  return <section className={styles.calibrationProfile} aria-label="Calibration evidence profile"><div><h5>Calibration evidence profile</h5><p>{profile.evidenceCount??0} active · {profile.retiredEvidenceCount??0} retired · {profile.totalConfirmedEvidenceCount??profile.evidenceCount??0} confirmed total</p></div><div className={styles.calibrationLedger}><strong>All current-contract evidence</strong>{evidence.map((item:any)=><article key={item.sourceRescueReceiptId} data-retired={item.status==='retired'}><span>{item.evidenceType==='blind_review_disagreement'?'Blind-review evidence':'Rescue receipt'} {String(item.sourceRescueReceiptId).slice(0,8)} · source audit {item.sourceRunId||'unknown'}</span><p>{item.evidenceType==='blind_review_disagreement'?'Derived from complete immutable judgments':'Confirmed'} {date(item.confirmedAt)} {item.evidenceType==='blind_review_disagreement'?'':`by ${item.confirmedBy||'operator'}`} · {item.status==='retired'?'retired and excluded':'active in future aggregate profiles'}</p>{item.blindReviewEvidence&&<details><summary>{item.blindReviewEvidence.disagreements?.length??0} classification disagreements · {item.blindReviewEvidence.reviewedCount??0}/{item.blindReviewEvidence.occurrenceCount??0} reviewed</summary><pre>{text(item.blindReviewEvidence.disagreements)}</pre></details>}{item.retirement?<small>{item.retirement.reason} · retired {date(item.retirement.retiredAt)} · immutable receipt {String(item.retirement.retirementId||'').slice(0,8)}</small>:item.evidenceType!=='blind_review_disagreement'&&<button type="button" className={styles.buttonDanger} disabled={Boolean(busy)} onClick={()=>{setRetiringReceiptId(item.sourceRescueReceiptId);setRetirementReason('')}}>Retire calibration evidence</button>}{retiringReceiptId===item.sourceRescueReceiptId&&!item.retirement&&<form className={styles.retirementForm} onSubmit={async event=>{event.preventDefault();if(!retirementReason.trim())return;const saved=await onRetireCalibration(item.sourceRescueReceiptId,retirementReason);if(saved){setRetiringReceiptId(null);setRetirementReason('')}}}><label className={styles.label}>Why should future audits ignore this evidence?<textarea className={`${styles.input} ${styles.textarea}`} value={retirementReason} maxLength={1000} required onChange={event=>setRetirementReason(event.target.value)} placeholder="Describe what made this calibration example misleading." /></label><p>The original calibration, rescue board, audit, verdict, and eligibility history remain unchanged.</p><div className={styles.rescueActions}><button type="submit" className={styles.buttonDanger} disabled={Boolean(busy)||!retirementReason.trim()}>{busy===`retirement:${item.sourceRescueReceiptId}`?'Retiring evidence…':'Create retirement receipt'}</button><button type="button" className={styles.buttonSecondary} disabled={Boolean(busy)} onClick={()=>{setRetiringReceiptId(null);setRetirementReason('')}}>Cancel</button></div></form>}</article>)}</div>{exclusions.length>0&&<div className={styles.calibrationExclusions}><strong>Excluded from future aggregate profiles</strong>{exclusions.map((item:any)=><article key={item.retirementId||item.sourceRescueReceiptId}><span>Receipt {String(item.sourceRescueReceiptId).slice(0,8)} · retired {date(item.retiredAt)} by {item.retiredBy||'operator'}</span><p>{item.reason}</p><small>Immutable retirement receipt {String(item.retirementId||'').slice(0,8)}</small></article>)}</div>}</section>;
}
function RunEvidence({
  actorId,vibeIdx,run,currentRun,priorRuns,selectedReadOnly,busy,disagreementReasons,editorialNote,onChoice,onReasonChange,onNoteChange,onSaveReasons,onFlag,onMisprint,onVisualJudgment,onSaveRescue,onExportRescue,onMarkCalibration,onRetireCalibration,onSelect,initialReceiptId,
}:{
  actorId:string;vibeIdx?:number;
  run:Run|null;currentRun:Run|null;priorRuns:Run[];selectedReadOnly:boolean;busy:string;disagreementReasons:string[];editorialNote:string;
  onChoice:(choice:'event'|'compiled'|'neither')=>void;onReasonChange:(reasons:string[])=>void;onNoteChange:(note:string)=>void;
  onSaveReasons:(event:React.FormEvent)=>void;onFlag:(candidateId:string,flagged:boolean,intent?:string,reasons?:string[])=>void;onMisprint:(candidate:AnyRecord,reason:MisprintReason,actualIdentity:string,note:string)=>void;onVisualJudgment:(occurrenceId:string,classification:string)=>void;onSaveRescue:(candidateIds:string[])=>void;onExportRescue:(receiptId:string)=>void;onMarkCalibration:(receiptId:string)=>void;onRetireCalibration:(receiptId:string,reason:string)=>Promise<boolean>;onSelect:(run:Run)=>void;initialReceiptId?:string;
}) {
  const review = run?.blindReview;
  const isLegacy = Boolean(run?.auditContract?.isLegacy);
  const revealed = Boolean(review?.choice);
  const evidenceAvailable = isLegacy || revealed || review?.status === 'unavailable';
  const isCurrent = Boolean(!selectedReadOnly && run?.runId && run.runId === currentRun?.runId);
  const rawResultsAvailable = Array.isArray(run?.rawResults);
  const rawResults = Array.isArray(run?.rawResults) ? run.rawResults : [];
  const unavailableIds = new Set((run?.rejections ?? []).filter((entry:AnyRecord)=>entry.kind==='image'&&entry.reason==='image_load_failed').map((entry:AnyRecord)=>entry.candidateId));
  const displayableCount = rawResultsAvailable ? rawResults.filter((item:AnyRecord)=>item.thumbnail&&!unavailableIds.has(item.candidateId)).length : 'Unavailable';
  const proposedCardCount = completeProposalCardCount(run);
  const visualCandidates=visualJudgmentCandidates(run);
  const judgedOccurrences=new Set((run?.humanVisualJudgments??EMPTY_RECORDS).map((receipt:AnyRecord)=>receipt.judgmentToken??receipt.sourceOccurrenceId));
  const visualJudgmentPending=visualCandidates.some((item:AnyRecord)=>!judgedOccurrences.has(item.judgmentToken??item.occurrenceId));
  const sections: Array<[string, string, unknown]>=[['Query ladder','queryRuns',run?.queryRuns],['Bounded raw results','rawResults',run?.rawResults],['Rejection ledger','rejections',run?.rejections],['Identity evidence','identityEvidence',run?.identityEvidence],['Detected event families','detectedEvents',run?.detectedEvents],['Strongest Event board','strongestEvent',run?.strongestEvent],['Strongest Compiled board','strongestCompiled',run?.strongestCompiled],['Winner','winner',run?.winner],['Alternate','alternate',run?.alternate],['Operator-derived curation signals','curationSignals',run?.curationReceipt?.calibrationSignals],['Calibration transfer proof','calibrationProof',run?.calibrationProof],['Curation receipt','curationReceipt',run?.curationReceipt],['Blind calibration receipt','blindReview',run?.blindReview],['Scheduling verdict','operatorVerdict',run?.operatorVerdict]];
  const boards = review?.boards ?? [];
  const disagreed = revealed && review?.agreement !== true;
  const auditRunPicker=currentRun?<AuditRunPicker run={run} currentRun={currentRun} priorRuns={priorRuns} onSelect={onSelect}/>:null;
  if(visualJudgmentPending)return <article id="actor-audit-evidence" className={`${styles.card} ${styles.cardWide}`}>
    <h5>Image-only calibration · audit {run?.runId}</h5>
    <BlindVisualJudgments run={run as Run} isCurrent={isCurrent&&!isLegacy} busy={busy} onSave={onVisualJudgment}/>
    <p className={styles.blindIsolationNotice}>Audit queries, ranks, proxy labels, board results, and system outcomes stay unavailable until every rejected thumbnail has one human judgment.</p>
    {auditRunPicker}
  </article>;
  return <article id="actor-audit-evidence" className={`${styles.card} ${styles.cardWide} ${isLegacy?styles.legacyCard:''}`}>
    <h5>{isLegacy?'Legacy audit · retained history':'Audit evidence'} {run?.runId?`· ${run.runId}`:''}</h5>
    {run ? <>
      {isLegacy&&<section className={styles.legacyAudit} role="status"><div className={styles.legacyAuditHeader}><span className={styles.legacyBadge}>Legacy audit</span><strong>Retained history — invalid under the current profile contract</strong></div><p>This board is preserved as historical evidence only. It cannot establish Daily Drop eligibility. Legacy audits are retained history: run-scoped controls are read-only unless the server policy declares an explicit Legacy write exception.</p>{isCurrent?<p><strong>Still available on this current Legacy head:</strong> retained image annotations, including duplicate-classification disputes, and append-only rescue-board handling. Board choices, judgments, reasons, Misprint changes, publication backfills, and calibration confirmation are read-only. Run a fresh audit to use those controls under the current identity, cluster, promise, and curation versions.</p>:<p><strong>Fully read-only retained Legacy run.</strong> Write exceptions apply only while a Legacy run is the current audit head. Open the current audit for annotations or rescue-board handling, or run a fresh audit for all current-contract controls.</p>}{run.auditContract?.legacyReasons?.length?<small>Contract changes: {run.auditContract.legacyReasons.map(reason=>reason.replaceAll('_',' ')).join(' · ')}</small>:null}</section>}
      <p className={styles.muted}>{run.scope} scope · started {date(run.startedAt)} · completed {date(run.completedAt)} · identity v{run.identityProfileVersion ?? '—'} · cluster v{run.aestheticClusterVersion ?? '—'} · promise v{run.promiseContractVersion ?? '—'} · curation v{run.curationVersion ?? run.curationReceipt?.curationVersion ?? run.curationReceipt?.version ?? '—'}</p>
      <PublicationJoinSummary receipt={run.publicationJoinReceipt} />
       {review?.status === 'unavailable' ? <section className={styles.boardUnavailable}><strong>Blind comparison unavailable</strong><p>{[run?.strongestEvent,run?.strongestCompiled].filter((board:any)=>Array.isArray(board?.candidates)&&board.candidates.length>=9).length===1?'This run produced one automatically qualified nine-card board. It can be approved for publication after both human confirmations; a second board is preferred for range, not required.':Object.values(run?.boardDiagnostics??{}).some((diagnostic:any)=>confirmsCompleteProposal(diagnostic))?'This run formed a complete nine-card proposal, but an automated publication gate did not pass. Review any retained proposal below, then replace its hero or reorder retained evidence in the operator board.':'This run did not form a complete nine-card proposal. Use the retained evidence to choose a rejection, query-work verdict, or save an exact nine-card board for publication.'}</p><BoardQualificationSummary run={run} /><PromisingPartialClusters run={run} /><PartialBoards run={run} /><RunnerUpDiagnostics run={run} /></section> : <section className={`${styles.boardReview} ${isLegacy?styles.legacyBoardReview:''}`} aria-label={isLegacy?'Historical visual board comparison':'Visual board comparison'}>
        <div className={styles.boardReviewHeader}>
          <div><h6>{revealed ? 'Independent choice recorded' : 'Blind board review'}</h6><p>{revealed ? `You chose ${review?.choice === 'neither' ? 'Neither' : review?.choice}. This result is frozen for this audit run.` : 'Both boards are equal-sized. Their left/right order is fixed for this run.'}</p></div>
          {revealed && <div className={styles.revealBadges}><span className={styles.winnerBadge}>System winner: {review?.systemWinner}</span><span className={review?.agreement ? styles.agreeBadge : styles.disagreeBadge}>{review?.agreement ? 'You agreed' : 'You disagreed'}</span></div>}
        </div>
        <div className={styles.boardComparison}>{boards.map(item=><BoardPreview key={item.mode} label={item.label} board={revealed ? run[item.mode === 'event' ? 'strongestEvent' : 'strongestCompiled'] : item.board} isWinner={revealed && review?.systemWinner===item.mode} revealed={revealed} />)}</div>
        {!revealed && isCurrent && !isLegacy && <div className={styles.blindChoice}>
          <p>Which board is the more compelling way to see this star in this Vibe Pack?</p>
          <div className={styles.choiceButtons}><button type="button" className={styles.buttonPrimary} disabled={busy==='blind-choice'} onClick={()=>onChoice('event')}>Choose Event</button><button type="button" className={styles.buttonPrimary} disabled={busy==='blind-choice'} onClick={()=>onChoice('compiled')}>Choose Compiled</button><button type="button" className={styles.button} disabled={busy==='blind-choice'} onClick={()=>onChoice('neither')}>Choose Neither</button></div>
          <small>Your first choice is permanent. Scores and the system winner are withheld until you choose.</small>
        </div>}
        {!revealed && (!isCurrent||isLegacy) && <p className={styles.historicalNotice}>{isLegacy?'This Legacy audit remains blinded history. Run a fresh audit for a current board choice.':'This historical run was never independently judged and remains blinded.'}</p>}
        {revealed && <><RevealSummary run={run} /><RunnerUpBoards run={run} /></>}
        {disagreed && isCurrent && !isLegacy && !run.operatorVerdict && <form className={styles.disagreement} onSubmit={onSaveReasons}>
          <div><strong>Why did you disagree?</strong><p>Choose every editorial instinct that mattered. “Neither” is a real result and still needs a reason.</p></div>
          <div className={styles.reasonGrid}>{DISAGREEMENT_REASONS.map(([value,label])=><label className={styles.reason} key={value}><input type="checkbox" checked={disagreementReasons.includes(value)} onChange={event=>onReasonChange(event.target.checked?[...disagreementReasons,value]:disagreementReasons.filter(item=>item!==value))}/><span>{label}</span></label>)}</div>
          {disagreementReasons.includes('other_editorial_instinct') && <label className={styles.label}>Other editorial instinct<textarea className={`${styles.input} ${styles.textarea}`} value={editorialNote} maxLength={1000} onChange={event=>onNoteChange(event.target.value)} required placeholder="Name the instinct the checklist missed." /></label>}
          <button className={styles.buttonPrimary} disabled={busy==='reasons'||!disagreementReasons.length||(disagreementReasons.includes('other_editorial_instinct')&&!editorialNote.trim())}>Save calibration reasons</button>
        </form>}
        {disagreed && isCurrent && run.operatorVerdict && <p className={styles.historicalNotice}>The scheduling receipt is finalized, so its calibration reasons stay frozen. Image-level pins and exclusions below remain editable as separate review receipts.</p>}
      </section>}
      {evidenceAvailable && <><BlindVisualJudgments run={run} isCurrent={isCurrent&&!isLegacy} busy={busy} onSave={onVisualJudgment}/><div className={styles.evidenceSummary}><strong>{displayableCount}</strong><span>displayable retained images</span><strong>{proposedCardCount}</strong><span>complete proposal cards</span><strong>{typeof run.displayCount === 'number' ? run.displayCount : 'Unavailable'}</strong><span>automatically publication-ready cards</span><strong>{typeof run.queryCount === 'number' ? run.queryCount : 'Unavailable'}</strong><span>queries audited</span><strong>{rawResultsAvailable ? rawResults.length : 'Unavailable'}</strong><span>retained results</span></div><CandidateFunnelSummary run={run}/><CalibrationLearningSummary run={run}/><RequestedGridReview actorId={actorId} vibeIdx={vibeIdx} run={run} isCurrent={isCurrent} busy={busy} onSave={onSaveRescue} onExport={onExportRescue} onMarkCalibration={onMarkCalibration} onRetireCalibration={onRetireCalibration} initialReceiptId={initialReceiptId}/><div className={styles.evidence} key={run.runId}>{sections.map(([label,field,value])=>{const unavailable=value===undefined||value===null;const recordedEmpty=Array.isArray(value)&&value.length===0;const unavailableReason=typeof run.evidenceUnavailableReasons?.[field]==='string'?run.evidenceUnavailableReasons[field].trim():'';return <details key={label}><summary>{label} <span className={styles.muted}>{label === 'Bounded raw results' ? `${isCurrent&&!isLegacy?'Current · writable':isLegacy&&isCurrent?'Legacy · annotations only':isLegacy?'Legacy · frozen read-only':'Retained · frozen read-only'} · ` : ''}{unavailable?'Unavailable':Array.isArray(value)?`${value.length} records`:''}</span></summary>{unavailable?<p className={styles.historicalNotice}>{unavailableReason?`Unavailable — ${unavailableReason}`:'Unavailable — this evidence was not recorded for this audit.'}</p>:recordedEmpty?<p className={styles.historicalNotice}>0 records were recorded for this audit.</p>:label === 'Bounded raw results' && rawResults.length > 0 ? <RawResultGrid run={run} isCurrent={isCurrent} isLegacy={isLegacy} busy={busy} onFlag={onFlag} onMisprint={onMisprint}/> : <pre>{text(value)}</pre>}</details>})}</div></>}
    </> : <p className={styles.empty}>Run an audit to open a blinded Event versus Compiled comparison.</p>}
    {auditRunPicker}
  </article>;
}

function PublicationJoinSummary({receipt}:{receipt?:PublicationJoinReceipt}) {
  if(!receipt)return <section className={styles.publicationJoin} aria-label="Publication matches"><div><strong>Publication matches</strong><p>No publication join is loaded for this retained run. Older audit history may predate publication matching.</p></div></section>;
  const counts=receipt.counts??{matched:0,missing:0,ambiguous:0,identity_unavailable:0};
  const occurrences=receipt.occurrences??[];
  return <section className={styles.publicationJoin} aria-labelledby="publication-join-title">
    <div className={styles.publicationJoinHeader}><div><strong id="publication-join-title">Publication matches</strong><p>Read-only join to immutable Daily Drop editions. Historical audits and manifests are unchanged.</p></div><div className={styles.publicationCounts}>
      {(['matched','missing','ambiguous','identity_unavailable'] as const).map(status=><span key={status} data-status={status}><b>{counts[status]??0}</b>{status==='identity_unavailable'?'Identity unavailable':status}</span>)}
    </div></div>
    {occurrences.length>0&&<div className={styles.publicationOccurrences}>{occurrences.map((occurrence,index)=><article key={`${occurrence.auditOccurrenceId??index}:${occurrence.auditIndex??index}`} data-status={occurrence.status}>
      <span><strong>Result {(occurrence.auditIndex??index)+1}</strong><small>{occurrence.status==='identity_unavailable'?'Identity unavailable':occurrence.status}</small></span>
      {occurrence.status==='matched'&&occurrence.matches?.[0]?.publicationDate?<a href={`${PUBLIC_ROUTE_PATHS.vibeAtlas}?date=${encodeURIComponent(occurrence.matches[0].publicationDate)}`}>{occurrence.matches[0].publicationDate} · card {Number(occurrence.matches[0].position)+1}</a>:occurrence.status==='ambiguous'?<div className={styles.publicationLinks}>{(occurrence.matches??[]).map((match,index)=><a key={`${match.publicationDate}:${match.position}:${index}`} href={`${PUBLIC_ROUTE_PATHS.vibeAtlas}?date=${encodeURIComponent(match.publicationDate??'')}`}>{match.publicationDate??'Unknown edition'} · card {Number(match.position)+1}</a>)}</div>:<span className={styles.muted}>{occurrence.status==='missing'?'No immutable edition match':'No stable image identity was retained'}</span>}
    </article>)}</div>}
  </section>;
}

function AuditRunPicker({run,currentRun,priorRuns,onSelect}:{run:Run|null;currentRun:Run;priorRuns:Run[];onSelect:(run:Run)=>void}) {
  const runs=[currentRun,...priorRuns];
  const label=(item:Run,index:number)=>`${item.auditContract?.isLegacy?'Legacy history':index===0?'Current':'Retained'} · ${item.runId} · ${date(item.completedAt)}`;
  return <label className={styles.label}>Audit run<select className={styles.select} value={run?.runId ?? ''} onChange={event=>{const selected=runs.find(item=>item.runId===event.target.value);if(selected)onSelect(selected)}}>{runs.map((item,index)=><option key={item.runId} value={item.runId}>{label(item,index)}</option>)}</select></label>;
}

const VISUAL_JUDGMENTS: Array<[string,string]> = [
  ['core','Core'],
  ['supporting','Supporting'],
  ['connective','Connective'],
  ['contradictory','Contradictory'],
  ['irrelevant','Irrelevant'],
];
function RawResultGrid({run,isCurrent,isLegacy,busy,onFlag,onMisprint}:{run:Run;isCurrent:boolean;isLegacy:boolean;busy:string;onFlag:(candidateId:string,flagged:boolean,intent?:string,reasons?:string[])=>void;onMisprint:(candidate:AnyRecord,reason:MisprintReason,actualIdentity:string,note:string)=>void}) {
  const rawResults = Array.isArray(run.rawResults) ? run.rawResults : [];
  const [challengeByCandidate,setChallengeByCandidate]=useState<Record<string,string>>({});
  const [misprintByCandidate,setMisprintByCandidate]=useState<Record<string,{reason:MisprintReason;actualIdentity:string;note:string}>>({});
  const selectedIds = new Set([
    ...(run.strongestEvent?.candidates ?? []),
    ...(run.strongestCompiled?.candidates ?? []),
    ...(run.boardDiagnostics?.event?.proposal?.candidates ?? []),
    ...(run.boardDiagnostics?.compiled?.proposal?.candidates ?? []),
  ].map((item:any)=>item.candidateId).filter(Boolean));
  const flags = run.editorialFeedback?.flags ?? [];
  return <div className={styles.resultGrid}>{rawResults.map((item:any,index:number)=>{
    const rejection=(run.rejections??[]).find((entry:any)=>entry.kind==='image'&&(entry.candidateId===item.candidateId||(!entry.candidateId&&entry.thumbnail===item.thumbnail&&entry.title===item.title)));
    const legacyDuplicateGuess=rejection?.reason==='legacy_duplicate_unverified';
    const flag=flags.find((entry:any)=>entry.candidateId===item.candidateId);
    const misprint=flag?.misprint??(run.editorialFeedback?.misprints??[]).find((entry:any)=>entry.candidateId===item.candidateId);
    const draft=misprintByCandidate[item.candidateId]??{reason:'wrong_actor' as MisprintReason,actualIdentity:'',note:''};
    const state=rejection&&!legacyDuplicateGuess?'rejected':selectedIds.has(item.candidateId)?'selected':'not_selected';
    const stateLabel=legacyDuplicateGuess?'Retained · old duplicate guess discarded':state==='rejected'?`Rejected · ${String(rejection?.reason??'curation gate').replaceAll('_',' ')}`:state==='selected'?'Selected for a candidate board':'Retained · not selected';
    return <article className={styles.result} data-state={state} data-flagged={Boolean(flag)} key={item.candidateId||`${item.link||item.thumbnail||item.title||'result'}-${index}`}>
      {isCurrent
        ? <button type="button" className={styles.resultVisual} disabled={busy===`flag:${item.candidateId}`||!item.candidateId} onClick={()=>onFlag(item.candidateId,flag?.intent!=='pin','pin')} aria-label={`${flag?.intent==='pin'?'Remove pin from':'Pin'} ${item.title||'this image'} for board`}>{item.thumbnail?<img src={item.thumbnail} alt="" loading="lazy"/>:<span className={styles.resultPlaceholder}>No thumbnail</span>}<span>{flag?.intent==='pin'?'Pinned for rescue review':'Pin this image'}</span></button>
        : <div className={styles.resultVisual}>{item.thumbnail?<img src={item.thumbnail} alt="" loading="lazy"/>:<span className={styles.resultPlaceholder}>No thumbnail</span>}<span>Frozen audit evidence</span></div>}
      <a className={styles.resultSourceLink} href={item.link||item.thumbnail||'#'} target="_blank" rel="noreferrer">{item.title||'Untitled result'} · {item.source||'Unknown source'} · Open source ↗</a>
      <span className={styles.resultState} data-state={state}>{stateLabel}</span>
      {rejection?.dropDetail&&<small className={styles.resultReason}>{rejection.dropDetail}</small>}
      {flag&&<small className={flag.disposition==='blocked'?styles.flagBlocked:styles.flagHonored}>{misprint?<><span>Preserved as a Misprint</span><br/>{misprint.label} · collectible evidence retained</>:flag.disposition==='excluded'?'Excluded from rescue board':flag.disposition==='blocked'?`${flag.intent==='challenge'?'Challenge saved':'Preference saved'} · blocked by ${String(flag.blockedReason).replaceAll('_',' ')}; find a usable equivalent`:`${String(flag.intent||'pin').replaceAll('_',' ')} saved · eligible for provisional review`}<br/>{flag.reasons?.length?`${flag.reasons.map((reason:string)=>reason.replaceAll('_',' ')).join(' · ')} · `:''}{date(flag.createdAt)} · {flag.createdBy}</small>}
      {!isCurrent&&<small className={styles.historicalNotice}>This evidence is frozen. Image actions are available only on the current audit.</small>}
      {isCurrent&&<div className={styles.intentButtons} aria-label={isLegacy?'Retained Legacy image annotations':'Image-level editorial flags'}>
        {([['pin','Pin for board'],['hero','Hero candidate'],['supporting','Good supporting card'],['exclude','Exclude']] as Array<[string,string]>).map(([intent,label])=><button type="button" key={intent} className={!misprint&&flag?.intent===intent?styles.flagButtonActive:styles.flagButton} disabled={!isCurrent||Boolean(misprint)||busy===`flag:${item.candidateId}`||busy===`misprint:${item.candidateId}`||!item.candidateId} onClick={()=>onFlag(item.candidateId,flag?.intent!==intent,intent)}>{label}</button>)}
      </div>}
      {isLegacy&&isCurrent&&<small className={styles.historicalNotice}>Retained annotation exception: image preferences and duplicate-classification disputes remain append-only. Misprint correction is read-only on Legacy audits.</small>}
      {isCurrent&&!isLegacy&&!misprint&&<details className={styles.misprintControls}><summary>Mark Misprint</summary><p>Preserve the collectible and correct the curator. Legendary is a separate promotion.</p><label>Reason<select className={styles.challengeSelect} value={draft.reason} onChange={event=>setMisprintByCandidate(current=>({...current,[item.candidateId]:{...draft,reason:event.target.value as MisprintReason}}))}>{MISPRINT_REASONS.map(reason=><option key={reason.value} value={reason.value}>{reason.label}</option>)}</select></label><small>{MISPRINT_REASONS.find(reason=>reason.value===draft.reason)?.description}</small>{draft.reason==='wrong_actor'&&<label>Who showed up? <span>(optional)</span><input className={styles.input} maxLength={160} value={draft.actualIdentity} onChange={event=>setMisprintByCandidate(current=>({...current,[item.candidateId]:{...draft,actualIdentity:event.target.value}}))} placeholder="e.g. Zhang Linghe auditioning as Liu Xueyi" /></label>}<label>Operator note <span>(optional)</span><textarea className={`${styles.input} ${styles.textarea}`} maxLength={400} value={draft.note} onChange={event=>setMisprintByCandidate(current=>({...current,[item.candidateId]:{...draft,note:event.target.value}}))} placeholder="What made this a Misprint?" /></label><button type="button" className={styles.misprintButton} disabled={busy===`misprint:${item.candidateId}`||!item.candidateId} onClick={()=>onMisprint(item,draft.reason,draft.actualIdentity,draft.note)}>{busy===`misprint:${item.candidateId}`?'Preserving…':'Preserve & correct'}</button></details>}
      {isCurrent&&rejection&&!legacyDuplicateGuess&&<details className={styles.challengeControls}><summary>Optional: dispute the system’s rejection label</summary><select className={styles.challengeSelect} value={challengeByCandidate[item.candidateId]??flag?.reasons?.[0]??''} onChange={event=>setChallengeByCandidate(current=>({...current,[item.candidateId]:event.target.value}))} aria-label="Why is the rejection classification wrong?"><option value="">What did the rejection get wrong?</option>{CHALLENGE_REASONS.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select><button type="button" className={flag?.intent==='challenge'?styles.flagButtonActive:styles.flagButton} disabled={busy===`flag:${item.candidateId}`||!item.candidateId||!(challengeByCandidate[item.candidateId]??flag?.reasons?.[0])} onClick={()=>{const reason=challengeByCandidate[item.candidateId]??flag?.reasons?.[0];onFlag(item.candidateId,flag?.intent!=='challenge','challenge',reason?[reason]:[])}}>{flag?.intent==='challenge'?'Remove classification dispute':'Save classification dispute'}</button></details>}
    </article>;
  })}</div>;
}

function RequestedGridReview({actorId,vibeIdx,run,isCurrent,busy,onSave,onExport,onMarkCalibration,onRetireCalibration,initialReceiptId}:{actorId:string;vibeIdx?:number;run:Run;isCurrent:boolean;busy:string;onSave:(candidateIds:string[])=>void;onExport:(receiptId:string)=>void;onMarkCalibration:(receiptId:string)=>void;onRetireCalibration:(receiptId:string,reason:string)=>Promise<boolean>;initialReceiptId?:string}) {
  const feedback=run.editorialFeedback;
  const flags=feedback?.flags??EMPTY_RECORDS;
  const review=feedback?.requestedReview;
  const retainedProposal=run.boardDiagnostics?.compiled?.proposal
    ?? run.boardDiagnostics?.event?.proposal
    ?? null;
  const saved=feedback?.operatorRescueBoard;
  const savedReceipts=useMemo<AnyRecord[]>(()=>{
    const receipts=Array.isArray(feedback?.operatorRescueBoards)?feedback.operatorRescueBoards:[];
    return saved&&!receipts.some((receipt:any)=>receipt.receiptId===saved.receiptId)?[saved,...receipts]:receipts;
  },[feedback?.operatorRescueBoards,saved]);
  const savedMatchesCurrentFeedback=Boolean(saved?.feedbackHash&&feedback?.feedbackHash&&saved.feedbackHash===feedback.feedbackHash);
  const rawResults=(run.rawResults??EMPTY_RECORDS) as AnyRecord[];
  const excludedIds=useMemo(()=>new Set(flags.filter((item:any)=>item.disposition==='excluded').map((item:any)=>item.candidateId)),[flags]);
  const unavailableIds=useMemo(()=>{
    const unavailable=new Set<string>();
    for(const item of rawResults)if(!item.thumbnail)unavailable.add(item.candidateId);
    for(const item of run.curationReceipt?.rawCandidates??[])if(item.dropReason==='image_load_failed')unavailable.add(item.candidateId);
    for(const item of run.rejections??[])if(item.kind==='image'&&item.reason==='image_load_failed')unavailable.add(item.candidateId);
    return unavailable;
  },[rawResults,run.curationReceipt?.rawCandidates,run.rejections]);
  const candidatePool=useMemo<AnyRecord[]>(()=>{
    const analyzedById=new Map<string,AnyRecord>((run.curationReceipt?.rawCandidates??EMPTY_RECORDS).map((item:AnyRecord)=>[item.candidateId,item]));
    return rawResults
      .filter(item=>item.candidateId&&item.thumbnail&&!excludedIds.has(item.candidateId)&&!unavailableIds.has(item.candidateId))
      .map(item=>{const analyzed=analyzedById.get(item.candidateId);return {...item,...(analyzed??{}),link:analyzed?.link||item.link,thumbnail:item.thumbnail};});
  },[rawResults,run.curationReceipt?.rawCandidates,excludedIds,unavailableIds]);
  const poolIds=useMemo(()=>new Set(candidatePool.map(item=>item.candidateId)),[candidatePool]);
  const reviewCandidates=review?.board?.candidates ?? retainedProposal?.candidates;
  const initialCandidates=useMemo<AnyRecord[]>(()=>(((review || retainedProposal)
    ? reviewCandidates
    : [])??[]).filter((item:any)=>poolIds.has(item.candidateId)).slice(0,9) as AnyRecord[],[
    review,
    reviewCandidates,
    retainedProposal,
    poolIds,
  ]);
  const [candidates,setCandidates]=useState<AnyRecord[]>(initialCandidates);
  const [draftHealth,setDraftHealth]=useState<Record<string,'healthy'|'unavailable'|'error'>>({});
  const [draftHealthBusy,setDraftHealthBusy]=useState(false);
  const draftHealthAbort=useRef<AbortController|null>(null);
  const draftSignature=candidates.map(item=>item.candidateId).join('|');
  useEffect(()=>{
    draftHealthAbort.current?.abort();
    setDraftHealth({});
    setDraftHealthBusy(false);
    return()=>draftHealthAbort.current?.abort();
  },[draftSignature,run.runId]);
  async function checkDraftNine() {
    if(!isCurrent||!actorId||!Number.isInteger(vibeIdx)||candidates.length!==9)return;
    const controller=new AbortController();
    draftHealthAbort.current?.abort();
    draftHealthAbort.current=controller;
    setDraftHealth({});
    setDraftHealthBusy(true);
    try {
      await Promise.all(Array.from({length:3},async(_,worker)=>{
        for(let position=worker;position<9;position+=3) {
          if(controller.signal.aborted)return;
          const candidateId=String(candidates[position].candidateId);
          let state:'healthy'|'unavailable'|'error'='error';
          try {
            const query=new URLSearchParams({actorId,vibeIdx:String(vibeIdx),runId:run.runId??'',candidateId});
            const response=await fetch(`/.netlify/functions/preflight-preview-card-health?${query}`,{
              credentials:'same-origin',cache:'no-store',signal:controller.signal,
            });
            const body=await response.json();
            if(response.ok&&body.actorId===actorId&&body.vibeIdx===vibeIdx
              &&body.runId===run.runId&&body.candidateId===candidateId
              &&(body.status==='healthy'||body.status==='unavailable'))state=body.status;
          } catch { /* A failed probe is never marked healthy. */ }
          if(controller.signal.aborted)return;
          setDraftHealth(current=>({...current,[candidateId]:state}));
        }
      }));
    } finally {
      if(!controller.signal.aborted)setDraftHealthBusy(false);
    }
  }
  const draftContextKey=`${run.runId??''}:${feedback?.feedbackHash??''}`;
  const [draftContext,setDraftContext]=useState(draftContextKey);
  const [viewedReceiptId,setViewedReceiptId]=useState<string|null>(initialReceiptId||null);
  const [retiringReceiptId,setRetiringReceiptId]=useState<string|null>(null);
  const [retirementReason,setRetirementReason]=useState('');
  const viewedReceipt=savedReceipts.find(receipt=>receipt.receiptId===viewedReceiptId)||null;
  useEffect(()=>{
    if(draftContext===draftContextKey)return;
    setCandidates(initialCandidates);
    setDraftContext(draftContextKey);
  },[draftContext,draftContextKey,initialCandidates]);
  useEffect(()=>{
    if(initialReceiptId&&savedReceipts.some(receipt=>receipt.receiptId===initialReceiptId)){setViewedReceiptId(initialReceiptId);return;}
    setViewedReceiptId(saved?.receiptId??null);
  },[initialReceiptId,saved?.receiptId,savedReceipts]);
  const blockedCount=unavailableIds.size;
  const excludedCount=excludedIds.size;
  const move=(index:number,direction:-1|1)=>setCandidates(current=>{const target=index+direction;if(target<0||target>=current.length)return current;const next=[...current];[next[index],next[target]]=[next[target],next[index]];return next;});
  const setHero=(index:number)=>setCandidates(current=>{if(current.length<5||index===4)return current;const next=[...current];[next[index],next[4]]=[next[4],next[index]];return next;});
  const toggleCandidate=(item:AnyRecord)=>setCandidates(current=>current.some(candidate=>candidate.candidateId===item.candidateId)?current.filter(candidate=>candidate.candidateId!==item.candidateId):current.length<9?[...current,item]:current);
  return <section className={styles.requestedReview}>
    <div className={styles.requestedReviewHeader}><div><h6>Operator rescue board</h6><p>This is your override. Choose any nine retained, displayable images and arrange them yourself. Composite, duplicate, anti-anchor, and Vibe labels remain visible as algorithm evidence, but they do not veto the rescue. Only unavailable images and your exclusions stay out. The original audit and Daily Drop eligibility never change.</p></div><span>{candidates.length}/9 chosen · {candidatePool.length} available · {blockedCount} unavailable · {excludedCount} excluded</span></div>
    {run.auditContract?.isLegacy&&(isCurrent?<p className={styles.historicalNotice}><strong>Retained rescue-board exception:</strong> you may arrange and save a new append-only rescue receipt from this Legacy evidence. Calibration confirmation and other run-scoped changes remain read-only.</p>:<p className={styles.historicalNotice}><strong>Read-only Legacy rescue history:</strong> this run is no longer current, so its rescue board and annotations cannot be changed. Open the current audit to use any permitted write exception.</p>)}
    {saved&&!savedMatchesCurrentFeedback&&<p className={styles.historicalNotice}>{review?'Your previous saved arrangement is retained as history. This board was rebuilt from the current image choices.':'Your previous saved arrangement is retained as history. Pin an image to start a new editable rescue board.'}</p>}
    {savedReceipts.length>0&&<section className={styles.rescueHistory} aria-label="Saved rescue board history">
      <div><h6>Saved rescue records</h6><p>Each record is immutable and saves to Collection automatically. Calibration remains a separate choice that affects only future audits; the historical audit and receipt never change.</p></div>
      <ol className={styles.rescueHistoryList}>{savedReceipts.map((receipt:any,index:number)=>{
        const matchesCurrentFeedback=receipt.feedbackHash===feedback?.feedbackHash;
        return <li className={receipt.receiptId===viewedReceiptId?styles.rescueHistoryItemSelected:styles.rescueHistoryItem} key={receipt.receiptId}>
          <button type="button" className={styles.rescueHistorySelect} onClick={()=>setViewedReceiptId(receipt.receiptId)} aria-pressed={receipt.receiptId===viewedReceiptId}>
            <strong>{index===0?'Latest saved board':'Saved board'}</strong>
            <span>{date(receipt.savedAt)} · 9 cards · {String(receipt.receiptId).slice(0,8)}</span>
            <small>{receipt.savedBy||'Operator'} · hero position 5 · {receipt.calibrationEvidence?.retirement?'calibration retired':receipt.calibrationEvidence?'calibration confirmed':matchesCurrentFeedback?'current feedback':'earlier feedback · view only'}</small>
          </button>
          <div className={styles.rescueRecordActions}><button type="button" className={styles.buttonSecondary} disabled={!isCurrent||Boolean(busy)||!matchesCurrentFeedback} onClick={()=>onExport(receipt.receiptId)}>Retry Collection save</button><button type="button" className={styles.buttonSecondary} disabled={Boolean(busy)||Boolean(run.auditContract?.isLegacy)||Boolean(receipt.calibrationEvidence)} onClick={()=>onMarkCalibration(receipt.receiptId)}>{receipt.calibrationEvidence?.retirement?'Calibration evidence retired':receipt.calibrationEvidence?'Calibration evidence confirmed':run.auditContract?.isLegacy?'Legacy evidence · records only':busy===`calibration:${receipt.receiptId}`?'Confirming calibration…':'Use as calibration evidence'}</button>{receipt.calibrationEvidence&&!receipt.calibrationEvidence.retirement&&<button type="button" className={styles.buttonDanger} disabled={Boolean(busy)} onClick={()=>{setViewedReceiptId(receipt.receiptId);setRetiringReceiptId(receipt.receiptId);setRetirementReason('')}}>Retire calibration evidence</button>}</div>
        </li>;
      })}</ol>
      {viewedReceipt&&<div className={styles.rescueHistoryPreview}><div className={styles.rescuePickerHeader}><strong>Viewing saved arrangement</strong><span>{date(viewedReceipt.savedAt)} · read-only record</span></div><p>This board is not the editable draft. Use it as a starting point to create a new append-only receipt. Calibration, when explicitly confirmed, affects only future audits.</p><div className={styles.rescueGrid}>{(viewedReceipt.board?.candidates??[]).map((item:any,index:number)=><article className={styles.rescueTile} data-hero={index===4} key={`${viewedReceipt.receiptId}-${item.candidateId||index}`}><a href={item.link||item.thumbnail||'#'} target="_blank" rel="noreferrer">{item.thumbnail?<img src={item.thumbnail} alt={item.title||`Saved rescue card ${index+1}`}/>:<span className={styles.resultPlaceholder}>No thumbnail</span>}<span>{index===4?'Hero · ':''}{item.title||`Card ${index+1}`}</span></a></article>)}</div><div className={styles.rescueActions}><button type="button" className={styles.buttonSecondary} disabled={!isCurrent||Boolean(busy)} onClick={()=>{setCandidates((viewedReceipt.board?.candidates??[]).filter((item:any)=>poolIds.has(item.candidateId)).slice(0,9));setViewedReceiptId(null);}}>Use as starting point</button><button type="button" className={styles.buttonSecondary} disabled={!isCurrent||Boolean(busy)||viewedReceipt.feedbackHash!==feedback?.feedbackHash} onClick={()=>onExport(viewedReceipt.receiptId)}>Retry Collection save</button><button type="button" className={styles.buttonSecondary} disabled={Boolean(busy)||Boolean(run.auditContract?.isLegacy)||Boolean(viewedReceipt.calibrationEvidence)} onClick={()=>onMarkCalibration(viewedReceipt.receiptId)}>{viewedReceipt.calibrationEvidence?.retirement?'Calibration evidence retired':viewedReceipt.calibrationEvidence?'Calibration evidence confirmed':run.auditContract?.isLegacy?'Legacy evidence · records only':'Use as calibration evidence'}</button></div>{viewedReceipt.calibrationEvidence?.retirement?<p className={styles.retirementReceipt}><strong>Calibration retired {date(viewedReceipt.calibrationEvidence.retirement.retiredAt)}</strong><span>{viewedReceipt.calibrationEvidence.retirement.reason}</span><small>Immutable retirement receipt {String(viewedReceipt.calibrationEvidence.retirement.retirementId||'').slice(0,8)} · original calibration and audit retained</small></p>:viewedReceipt.calibrationEvidence&&<p className={styles.requestedSummary}>Confirmed {date(viewedReceipt.calibrationEvidence.confirmedAt)}. Future runs may use its query, source, visual-cluster, hero, ranking, and anti-anchor signals. Approval stays blocked until a fresh run transfers a positive signal beyond these exact nine.</p>}{retiringReceiptId===viewedReceipt.receiptId&&viewedReceipt.calibrationEvidence&&!viewedReceipt.calibrationEvidence.retirement&&<form className={styles.retirementForm} onSubmit={async event=>{event.preventDefault();if(!retirementReason.trim())return;const saved=await onRetireCalibration(viewedReceipt.receiptId,retirementReason);if(saved){setRetiringReceiptId(null);setRetirementReason('')}}}><label className={styles.label}>Why should future audits ignore this evidence?<textarea className={`${styles.input} ${styles.textarea}`} value={retirementReason} maxLength={1000} required onChange={event=>setRetirementReason(event.target.value)} placeholder="Describe what made this calibration example misleading." /></label><p>The original calibration, rescue board, audit, verdict, and eligibility history will remain unchanged. This creates a separate immutable retirement receipt.</p><div className={styles.rescueActions}><button type="submit" className={styles.buttonDanger} disabled={Boolean(busy)||!retirementReason.trim()}>{busy===`retirement:${viewedReceipt.receiptId}`?'Retiring evidence…':'Create retirement receipt'}</button><button type="button" className={styles.buttonSecondary} disabled={Boolean(busy)} onClick={()=>{setRetiringReceiptId(null);setRetirementReason('')}}>Cancel</button></div></form>}</div>}
    </section>}
    <div className={styles.rescuePickerHeader}><strong>Choose your nine</strong><span>Click an image to {candidates.length===9?'remove it before choosing another':'add or remove it'}.</span></div>
    <div className={styles.rescuePicker}>{candidatePool.map(item=>{const selectedIndex=candidates.findIndex(candidate=>candidate.candidateId===item.candidateId);const selected=selectedIndex>=0;return <button type="button" className={selected?styles.rescuePickSelected:styles.rescuePick} aria-pressed={selected} disabled={!selected&&candidates.length>=9} onClick={()=>toggleCandidate(item)} key={item.candidateId}><img src={item.thumbnail} alt={item.title||'Retained rescue candidate'}/><span>{selected?`Chosen ${selectedIndex+1}`:'Add'}</span></button>;})}</div>
    {candidates.length>0?<div className={styles.rescueGrid} aria-label="Editable rescue board">{candidates.map((item,index)=><article className={styles.rescueTile} data-hero={index===4} key={item.candidateId}><a href={item.link||item.thumbnail||'#'} target="_blank" rel="noreferrer">{item.thumbnail?<img src={item.thumbnail} alt={item.title||`Rescue card ${index+1}`}/>:<span className={styles.resultPlaceholder}>No thumbnail</span>}<span>{index===4?'Hero · ':''}{item.title||`Card ${index+1}`}</span></a><div><button type="button" disabled={index===0} onClick={()=>move(index,-1)} aria-label={`Move card ${index+1} earlier`}>←</button><button type="button" disabled={candidates.length<5||index===4} onClick={()=>setHero(index)} aria-label={`Make card ${index+1} the hero`}>Hero</button><button type="button" disabled={index===candidates.length-1} onClick={()=>move(index,1)} aria-label={`Move card ${index+1} later`}>→</button></div></article>)}</div>:<p className={styles.boardEmpty}>Choose the first image for this rescue board.</p>}
    <div className={styles.cardHealthGrid} aria-label="Editable board source health">{candidates.map((item,index)=><span key={item.candidateId} data-state={draftHealth[item.candidateId]||'unchecked'}>Card {index+1}: {draftHealth[item.candidateId]==='healthy'?'source reachable':draftHealth[item.candidateId]==='unavailable'?'source unavailable':draftHealth[item.candidateId]==='error'?'check unavailable':'not checked'}</span>)}</div>
    <div className={styles.rescueActions}><button type="button" className={styles.buttonSecondary} disabled={!isCurrent||draftHealthBusy||candidates.length!==9} onClick={()=>void checkDraftNine()}>{draftHealthBusy?'Checking all nine…':'Check these nine sources'}</button><button type="button" className={styles.buttonPrimary} disabled={!isCurrent||busy==='rescue-board'||candidates.length!==9} onClick={()=>onSave(candidates.map(item=>item.candidateId))}>{busy==='rescue-board'?'Saving board to Collection…':candidates.length===9?'Save my nine to Collection':'Choose nine to save'}</button><button type="button" className={styles.buttonSecondary} disabled={!candidates.length} onClick={()=>setCandidates([])}>Clear board</button>{savedMatchesCurrentFeedback&&saved&&<><button type="button" className={styles.buttonSecondary} disabled={!isCurrent||Boolean(busy)} onClick={()=>onExport(saved.receiptId)}>{busy==='export-rescue-board'?'Retrying Collection save…':'Retry Collection save'}</button><span>Last saved {date(saved.savedAt)} by {saved.savedBy}</span></>}</div>
    {(review?.board||retainedProposal)&&<p className={styles.requestedSummary}>The suggested starting arrangement is editable. Your saved nine are the operator override.</p>}
    {blockedCount>0&&<div className={styles.blockedFlags}>{[...unavailableIds].map(candidateId=>{const item=rawResults.find(candidate=>candidate.candidateId===candidateId);return <span key={candidateId}><strong>{item?.title||candidateId}</strong> is unavailable because the audit could not load a usable image from its retained URL.</span>;})}</div>}
  </section>;
}

function PartialBoards({run}:{run:Run}) {
  const boards = [
    run.strongestEvent ? { label: 'Event qualified board', board: run.strongestEvent } : run.boardDiagnostics?.event?.proposal ? { label: 'Event complete proposal · automated gate not passed', board: run.boardDiagnostics.event.proposal } : null,
    run.strongestCompiled ? { label: 'Compiled qualified board', board: run.strongestCompiled } : run.boardDiagnostics?.compiled?.proposal ? { label: run.boardDiagnostics.compiled.reasonCode==='hero_not_fulfilled'?'Compiled complete board · Hero review needed':'Compiled complete proposal · automated gate not passed', board: run.boardDiagnostics.compiled.proposal } : null,
  ].filter(Boolean) as Array<{label:string;board:AnyRecord}>;
   if (!boards.length) return Object.values(run.boardDiagnostics??{}).some(diagnostic=>confirmsCompleteProposal(diagnostic))
     ? <p className={styles.boardEmpty}>This historical receipt confirms that a complete nine-card proposal formed, but the older audit format did not retain its exact arrangement. Rerun the audit to preserve proposed boards, or arrange the 36 retained images below.</p>
     : <p className={styles.boardEmpty}>No complete nine-card proposal formed.</p>;
   return <div className={styles.partialBoards}><h6>Complete nine-card proposal{boards.length > 1 ? 's' : ''}</h6><p>These proposals reached nine images. A proposal that missed an automated publication gate remains visible for editorial review; use the operator board below to replace its hero, reorder it, and save an exact approved arrangement.</p><div className={styles.boardComparison}>{boards.map(item=><BoardPreview key={item.label} label={item.label} board={item.board} isWinner={false} revealed={false} />)}</div></div>;
}

function PromisingPartialClusters({run}:{run:Run}) {
  const clusters = Array.isArray(run.partialClusters) ? run.partialClusters : [];
  const rawResults = Array.isArray(run.rawResults) ? run.rawResults : [];
  if (!clusters.length) return null;
  return <section className={styles.partialClusterReview} aria-label="Promising partial clusters">
    <div><h6>Promising partial evidence</h6><p>These coherent clusters are leads, not boards. They remain ineligible for the Daily Drop until nine distinct cards pass every gate.</p></div>
    {clusters.map((cluster:AnyRecord) => {
      const candidateIds = new Set(cluster.candidateIds ?? []);
      const candidates = rawResults.filter((item:AnyRecord)=>candidateIds.has(item.candidateId));
      return <article className={styles.partialCluster} key={cluster.id}>
        <div className={styles.partialClusterHeader}><strong>{cluster.label ?? cluster.id}</strong><span>{cluster.cardCount ?? candidates.length}/{cluster.requiredCount ?? 9} coherent cards</span></div>
        <p>{cluster.summary}</p>
        {candidates.length > 0 && <div className={styles.partialClusterImages}>{candidates.map((item:AnyRecord,index:number)=><a href={item.link||item.thumbnail||'#'} target="_blank" rel="noreferrer" key={item.candidateId||index}>{item.thumbnail?<img src={item.thumbnail} alt={item.title||`${cluster.label} evidence ${index+1}`} loading="lazy"/>:<span className={styles.resultPlaceholder}>No thumbnail</span>}</a>)}</div>}
        {Array.isArray(cluster.suggestedSearches)&&cluster.suggestedSearches.length>0&&<div className={styles.partialSearches}><strong>Search next</strong>{cluster.suggestedSearches.map((suggestion:AnyRecord,index:number)=><div key={`${suggestion.kind}-${index}`}><code>{suggestion.query}</code><span>{suggestion.rationale}</span></div>)}</div>}
      </article>;
    })}
  </section>;
}
function BoardQualificationSummary({run}:{run:Run}) {
  const diagnostics = run.boardDiagnostics || {};
  const modes: Array<['event'|'compiled', string]> = [['event', 'Event'], ['compiled', 'Compiled']];
  return <div className={styles.boardQualification} aria-label="Board qualification diagnostics">{modes.map(([mode, label]) => {
    const diagnostic = diagnostics[mode];
    const available = diagnostic?.available ?? Boolean(run[mode === 'event' ? 'strongestEvent' : 'strongestCompiled']);
    const completeProposal = confirmsCompleteProposal(diagnostic);
    const heroReviewNeeded = diagnostic?.reasonCode === 'hero_not_fulfilled' && completeProposal;
    return <div className={styles.boardQualificationRow} data-condition={heroReviewNeeded?'hero-review-needed':available?'qualified':completeProposal?'review-needed':'missing'} key={mode}><strong>{available ? `${label} board automatically qualified` : heroReviewNeeded ? `${label} complete board · Hero review needed` : completeProposal ? `${label} complete proposal · automated gate not passed` : `${label} proposal missing`}</strong><span>{available ? `${diagnostic?.candidateCount ?? 9} usable frames qualified.` : diagnostic?.summary || `No complete ${label} proposal formed.`}</span>{completeProposal&&!diagnostic?.proposal&&<small>Exact arrangement not retained by this older audit receipt; rerun to preserve it.</small>}</div>;
  })}</div>;
}

function CalibrationLearningSummary({run}:{run:Run}) {
  const ranking = run.calibrationQueryRanking;
  const signals = run.curationReceipt?.calibrationSignals;
  const proof = run.calibrationProof;
  const learnedQueries = Array.isArray(ranking?.learnedQueries)
    ? ranking.learnedQueries
    : Array.isArray(signals?.preferredQueries) ? signals.preferredQueries : [];
  const usedQueries = Array.isArray(ranking?.learnedQueriesUsed)
    ? ranking.learnedQueriesUsed
    : (run.queryRuns ?? [])
      .filter((queryRun:AnyRecord)=>queryRun.learnedRescueQuery)
      .map((queryRun:AnyRecord)=>queryRun.query);
  const supportingCards = new Map<string, AnyRecord>();
  for (const mode of ['event', 'compiled']) {
    for (const candidate of run[mode === 'event' ? 'strongestEvent' : 'strongestCompiled']?.candidates ?? []) {
      if (candidate.calibration?.supportingAdmission === true) {
        supportingCards.set(candidate.candidateId, candidate);
      }
    }
  }
  if (!ranking && !signals && !proof) return null;
  const validEffectCount = Number.isFinite(proof?.beyondExactSavedNineCount)
    && Number.isInteger(proof.beyondExactSavedNineCount)
    && proof.beyondExactSavedNineCount >= 0;
  const validScoreDelta = Number.isFinite(proof?.scoreDelta);
  const validReproducedProof = validEffectCount
    && proof.beyondExactSavedNineCount > 0
    && validScoreDelta;
  const transferSucceeded = proof?.status === 'reproduced_beyond_saved_nine'
    && validReproducedProof;
  const transferFailed = proof?.status === 'reaudit_not_yet_reproduced'
    || (proof?.status === 'reproduced_beyond_saved_nine' && !validReproducedProof);
  const effectCount = validEffectCount
    ? `${proof.beyondExactSavedNineCount} effect${proof.beyondExactSavedNineCount === 1 ? '' : 's'} beyond the exact saved nine`
    : 'Effect count unavailable';
  const scoreDelta = validScoreDelta
    ? `score delta ${proof.scoreDelta.toFixed(3)}`
    : 'score delta unavailable';
  return <section className={styles.calibrationLearning} aria-label="Rescue learning review">
    <div className={styles.calibrationLearningHeader}>
      <div>
        <h6>Rescue learning used in this fresh audit</h6>
        <p>Learned search preferences are evidence about ranking, not a replacement for identity, image-safety, or Vibe promise gates.</p>
      </div>
      {proof && <span className={transferSucceeded ? styles.calibrationPass : styles.calibrationPending}>{transferSucceeded ? 'Transfer reproduced' : transferFailed ? 'Transfer not reproduced' : proof.status?.replaceAll('_', ' ')}</span>}
    </div>
    {learnedQueries.length > 0 && <div className={styles.calibrationQueries}>
      <strong>Learned rescue queries used</strong>
      <div>{learnedQueries.map((query:string)=><code data-used={usedQueries.includes(query)} key={query}>{query}{usedQueries.includes(query) ? ' · used' : ' · not returned'}</code>)}</div>
    </div>}
    {supportingCards.size > 0 && <div className={styles.calibrationSupports}>
      <strong>Calibration-backed supporting cards</strong>
      <p>{supportingCards.size} fresh board card{supportingCards.size === 1 ? '' : 's'} admitted through transferable evidence. The reasons below show what admitted each card.</p>
      <div>{[...supportingCards.values()].map((candidate:AnyRecord)=><article key={candidate.candidateId}>
        <strong>{candidate.title || candidate.candidateId}</strong>
        <span>{text(candidate.calibration.supportingAdmissionEvidence?.signals || candidate.calibration.transferablePositive || candidate.calibration.positive)}</span>
      </article>)}</div>
    </div>}
    {proof && <div className={`${styles.calibrationProof} ${transferFailed ? styles.calibrationProofFailed : ''}`}>
      <strong>{transferFailed ? 'Failed transfer remains visible' : transferSucceeded ? 'Transfer evidence' : 'Transfer proof'}</strong>
      <span>{proof.summary}</span>
      <small>{effectCount} · {scoreDelta}</small>
      {transferFailed && <small>Approval gates remain unchanged: a missing transfer proof does not make this board eligible, and calibration cannot bypass a failed image or anti-anchor gate.</small>}
    </div>}
  </section>;
}

function CandidateFunnelSummary({run}:{run:Run}) {
  const analysis = run.calibrationAnalysis;
  const distribution = analysis?.failureDistribution;
  const queryYield = analysis?.queryVisualYield ?? [];
  const retrieval = run.retrievalRepetition;
  const retrievalRungs = retrieval?.rungs ?? [];
  const recordedCount = (value:unknown) => typeof value === 'number' ? String(value) : 'Unavailable';
  const hasCompleteOverlapDetail = retrievalRungs.length > 0
    && retrievalRungs.every((rung:AnyRecord)=>Array.isArray(rung.overlapsWithEarlierRungs));
  const families = analysis?.sameShootFamilies ?? [];
  if (!analysis || !distribution) return null;
  const viableFamilies = families.filter((family:AnyRecord)=>family.viableFourToEight);
  const rejectedCandidates = (analysis.candidates ?? []).filter((candidate:AnyRecord)=>
    !candidate.selected && (candidate.dropReason || candidate.visualClass));
  return <section className={styles.calibrationLearning} aria-label="Candidate loss funnel">
    <div className={styles.calibrationLearningHeader}><div><h6>Where expressive images left the funnel</h6><p>Counts are diagnostic only. Recommendations stay deferred until this distribution has been reviewed.</p></div><span className={styles.calibrationPending}>Read-only evidence</span></div>
    {retrieval&&<section className={styles.retrievalRepetition} aria-label="Retrieval repetition">
      <div><h6>Retrieval repetition</h6><p>Exact result and image identity repetition is measured before promise, ranking, deduplication, or composition decisions. It does not change queries or selection.</p></div>
      <div className={styles.evidenceSummary}>
        <strong>{recordedCount(retrieval.occurrenceCount)}</strong><span>result occurrences</span>
        <strong>{recordedCount(retrieval.uniqueCandidateIdentityCount)}</strong><span>unique candidate identities</span>
        <strong>{recordedCount(retrieval.uniqueImageIdentityCount)}</strong><span>unique image identities</span>
        <strong>{recordedCount(retrieval.repeatedImageOccurrenceCount)}</strong><span>repeated image occurrences</span>
      </div>
      <div className={styles.retrievalRungs}>{retrievalRungs.map((rung:AnyRecord)=><article key={`${rung.ladderRung}:${rung.query}`}>
        <strong>Rung {Number(rung.ladderRung)+1} · {rung.query}</strong>
        <span>{recordedCount(rung.occurrenceCount)} occurrences · {recordedCount(rung.uniqueImageIdentityCount)} unique images · {typeof rung.incrementalImageIdentityCount === 'number' ? `+${rung.incrementalImageIdentityCount}` : 'Unavailable'} new images</span>
        <small>{!Array.isArray(rung.overlapsWithEarlierRungs)
          ? 'Exact overlap detail unavailable for this rung'
          : rung.overlapsWithEarlierRungs.length
            ? rung.overlapsWithEarlierRungs.map((overlap:AnyRecord)=>`rung ${Number(overlap.ladderRung)+1}: ${overlap.exactImageIdentityOverlapCount} exact`).join(' · ')
            : 'First rung · no earlier overlap'}</small>
      </article>)}</div>
      <details><summary>{hasCompleteOverlapDetail?'Exact overlap receipt':'Partial retrieval receipt · exact overlap unavailable'}</summary>
        {!hasCompleteOverlapDetail&&<p>Exact overlap detail is unavailable in this retained receipt. Recorded occurrence, unique-image, and incremental-yield values remain immutable and visible.</p>}
        <pre>{text(retrieval)}</pre>
      </details>
    </section>}
    <div className={styles.evidenceSummary}>
      <strong>{recordedCount(distribution.queryNotVisibleToCuration)}</strong><span>hidden below ranked query cutoff</span>
      <strong>{recordedCount(distribution.filteredBeforeAnalysis)}</strong><span>failed image or safety gates</span>
      <strong>{recordedCount(distribution.exactDuplicates)}</strong><span>exact copies collapsed</span>
      <strong>{recordedCount(distribution.transformedDuplicates)}</strong><span>transformed copies measured</span>
      <strong>{recordedCount(distribution.promiseRejected)}</strong><span>contradictory or irrelevant</span>
      <strong>{recordedCount(distribution.selected)}</strong><span>selected by the winning board</span>
      <strong>{recordedCount(distribution.published)}</strong><span>{distribution.publishedStatus?.replaceAll('_',' ') ?? 'publication unknown'}</span>
    </div>
    <details><summary>Query and ladder-rung yield <span className={styles.muted}>{queryYield.length} queries</span></summary><pre>{text(queryYield)}</pre></details>
    <details><summary>Search cache provenance <span className={styles.muted}>{run.queryRuns?.length ?? 0} receipts</span></summary>
      <p>Diagnostic only. Receipts distinguish a requested or locally applied bypass from a provider-confirmed uncached response. Unknown cache telemetry is never presented as a miss or proof of bypass.</p>
      <pre>{text((run.queryRuns ?? []).map((queryRun:AnyRecord)=>({
        query:queryRun.query,
        cache:queryRun.cacheProvenance,
        resultFingerprint:queryRun.resultFingerprint,
        providerSelectionOrder:queryRun.providerSelectionOrder,
        providerFetchOrder:queryRun.providerFetchOrder,
      })))}</pre>
    </details>
    <details><summary>Same-shoot family sizes <span className={styles.muted}>{viableFamilies.length} viable 4–8 image families</span></summary><pre>{text(families)}</pre></details>
    <details><summary>Separate duplicate, motif, and redundancy measures</summary><pre>{text({duplicateClasses:analysis.duplicateClasses,recurringMotifs:analysis.recurringMotifs,editorialRedundancy:analysis.editorialRedundancy})}</pre></details>
    <details><summary>Blind rejected-candidate classification <span className={styles.muted}>{rejectedCandidates.length} images</span></summary>
      <p>{text(analysis.classificationLimitations)}</p>
      <div className={styles.partialClusterImages}>{rejectedCandidates.map((candidate:AnyRecord)=><a href={candidate.thumbnail||'#'} target="_blank" rel="noreferrer" key={candidate.occurrenceId}>
        {candidate.thumbnail?<img src={candidate.thumbnail} alt={candidate.title||'Rejected candidate'} loading="lazy"/>:<span className={styles.resultPlaceholder}>No thumbnail</span>}
        <small>{candidate.visualClass ?? 'unclassified'} · {candidate.dropReason ?? 'post-ranking omission'}</small>
      </a>)}</div>
    </details>
    <HumanProxyComparison comparison={run.humanProxyComparison}/>
  </section>;
}

function HumanProxyComparison({comparison}:{comparison?:AnyRecord}) {
  if(!comparison)return null;
  const dimensions:Array<[string,AnyRecord[]]>=[
    ['Proxy class',comparison.byProxyClass??EMPTY_RECORDS],
    ['Query ladder',comparison.byQueryLadder??EMPTY_RECORDS],
    ['Rejection stage',comparison.byRejectionStage??EMPTY_RECORDS],
  ];
  const percent=(value:unknown)=>typeof value==='number'?`${Math.round(value*100)}%`:'—';
  return <section className={styles.humanProxyComparison} aria-label="Human versus proxy calibration comparison">
    <div className={styles.calibrationLearningHeader}><div><h6>Human judgment versus proxy</h6><p>Only singly judged occurrences count toward agreement. Missing and multiply judged evidence is excluded, not resolved by inference.</p></div><span className={comparison.sampleSufficient?styles.calibrationPass:styles.calibrationPending}>{comparison.sampleSufficient?'Reviewable sample':'Sample incomplete'}</span></div>
    <div className={styles.evidenceSummary}><strong>{comparison.reviewedCount??0}</strong><span>reviewed of {comparison.occurrenceCount??0}</span><strong>{percent(comparison.agreementRate)}</strong><span>overall agreement</span><strong>{comparison.missingCount??0}</strong><span>missing</span><strong>{comparison.multiplyJudgedCount??0}</strong><span>multiply judged</span></div>
    {(comparison.missingCount>0||comparison.multiplyJudgedCount>0)&&<details><summary>Occurrence exceptions</summary><pre>{text({missing:comparison.missingOccurrences,multiplyJudged:comparison.multiplyJudgedOccurrences})}</pre></details>}
    {comparison.comparisonWithheldUntilComplete?<p>Grouped proxy comparisons stay hidden until the minimum reviewed sample is complete, with no missing or multiply judged occurrences.</p>:dimensions.map(([label,rows])=><details key={label} open={label==='Proxy class'}><summary>{label} agreement <span className={styles.muted}>{rows.length} groups</span></summary><div className={styles.comparisonTable}>{rows.map(row=><div key={row.key}><strong>{String(row.key).replaceAll('_',' ')}</strong><span>{row.reviewedCount}/{row.occurrenceCount} reviewed</span><span>{percent(row.agreementRate)} agreement</span><span>{row.disagreementCount} disagree · {row.disagreementTransitions?.map((item:AnyRecord)=>`${item.transition} (${item.count})`).join(', ')||'no class transitions'}</span></div>)}</div></details>)}
    <div className={styles.calibrationRecommendation} data-status={comparison.recommendation?.status}><strong>Calibration recommendation</strong><p>{comparison.recommendation?.summary}</p><small>Diagnostic only. Ranking, eligibility, publication scoring, and existing receipts are unchanged. Any scoring change requires a separate approved task.</small></div>
  </section>;
}

function RevealSummary({run}:{run:Run}) {
  const winnerMode = run.blindReview?.systemWinner;
  const decisive = run.curationReceipt;
  return <div className={styles.revealSummary}>
    <div><span className={styles.muted}>Decisive evidence</span><strong>{decisive?.rationale || 'The frozen score components determined the system winner.'}</strong><p>{text(decisive?.signals)}</p></div>
    <div><span className={styles.muted}>Experiment snapshot</span><strong>{run.blindReview?.experiment?.eventBoard?.boardId} · {run.blindReview?.experiment?.compiledBoard?.boardId}</strong><p>Curation v{run.blindReview?.experiment?.curationVersion ?? '—'} · frozen winner {winnerMode}</p></div>
  </div>;
}

function RunnerUpBoards({run}:{run:Run}) {
  const boards = [
    ...(Array.isArray(run.eventAlternatives) ? run.eventAlternatives.map((board:AnyRecord,index:number)=>({label:`Event runner-up ${index + 1}`,board})) : []),
    ...(Array.isArray(run.compiledAlternatives) ? run.compiledAlternatives.map((board:AnyRecord,index:number)=>({label:`Compiled runner-up ${index + 1}`,board})) : []),
  ];
  return <section className={styles.runnerUps}><div><h6>Runner-up boards</h6><p>Revealed only after the independent choice. Every board below changes enough cards and makes a different editorial argument.</p></div>{boards.length?<div className={styles.boardComparison}>{boards.map(item=><BoardPreview key={item.label} label={item.label} board={item.board} isWinner={false} revealed />)}</div>:null}<RunnerUpDiagnostics run={run} /></section>;
}

function RunnerUpDiagnostics({run}:{run:Run}) {
  const diagnostics = run.runnerUpDiagnostics || {};
  return <div className={styles.runnerUpDiagnostics} aria-label="Runner-up availability">{(['event','compiled'] as const).map(mode=><div key={mode}><strong>{mode === 'event' ? 'Event' : 'Compiled'}</strong><span>{diagnostics[mode]?.summary || `No meaningful ${mode === 'event' ? 'Event' : 'Compiled'} runner-up was recorded for this audit.`}</span></div>)}</div>;
}

function BoardPreview({label,board,isWinner,revealed}:{label:string;board?:AnyRecord|null;isWinner:boolean;revealed:boolean}) {
  const candidates = Array.isArray(board?.candidates) ? board.candidates : [];
  return <article className={`${styles.board} ${isWinner ? styles.boardWinner : ''}`}>
    <div className={styles.boardHeader}><div><strong>{label}</strong>{isWinner && <span className={styles.boardTag}>System winner</span>}</div><small>{revealed && typeof board?.score === 'number' ? `score ${board.score.toFixed(2)}` : candidates.length >= 9 ? '9-card board' : 'No complete board'}</small></div>
    {revealed&&board?.editorialArgument?.thesis?<div className={styles.editorialArgument}><strong>Editorial argument</strong><p>{board.editorialArgument.thesis}</p>{typeof board.editorialArgument.changedCardCount==='number'?<small>{board.editorialArgument.changedCardCount} cards changed · {text(board.editorialArgument.signals)}</small>:null}</div>:null}
    {candidates.length > 0 ? <div className={styles.boardGrid}>{candidates.map((item:any,index:number)=>{
      const calibratedSupporting=revealed&&item.calibration?.supportingAdmission===true;
      const evidence=item.calibration?.supportingAdmissionEvidence?.signals||item.calibration?.transferablePositive||[];
      return <div className={styles.boardTileWrap} key={`${item.link || item.thumbnail || item.title || 'board-image'}-${index}`}><a className={styles.boardTile} href={item.link || item.thumbnail || '#'} target="_blank" rel="noreferrer">{item.thumbnail ? <img src={item.thumbnail} alt={item.title || `${label} image ${index + 1}`} loading="lazy" /> : <span className={styles.resultPlaceholder}>No thumbnail</span>}<span>{item.title || `Frame ${index + 1}`}</span></a>{calibratedSupporting&&<small className={styles.calibrationCardBadge}>Calibration-backed support<span>{text(evidence)}</span></small>}</div>;
    })}</div> : <p className={styles.boardEmpty}>No complete 9-image board survived this audit.</p>}
    {revealed && board?.promise && <p className={styles.promiseReceipt}>Automated promise recognition: {board.promise.coreCount ?? 0}/9 · hero {board.promise.heroFulfillment === 1 ? 'fulfilled' : 'not recognized'} · single-frame {Math.round(Number(board.promise.singleFrameRatio ?? 0) * 100)}%</p>}
    {revealed && board?.scoreBreakdown && <div className={styles.scoreBreakdown}>{Object.entries(board.scoreBreakdown).map(([key,value]:[string,any])=><div key={key}><span>{key.replace(/[A-Z]/g,letter=>` ${letter}`).toLowerCase()}</span><strong>{Number(value.contribution ?? 0).toFixed(3)}</strong><small>{Number(value.value ?? 0).toFixed(2)} × {Number(value.weight ?? 0).toFixed(2)}</small></div>)}</div>}
  </article>;
}

function collectionGridFromRescueExport(rescue: RescueExport): GridRecord {
  if (rescue.candidates.length !== 9 || rescue.candidates.some(candidate => !candidate.candidateId || !candidate.thumbnail)) {
    throw new Error('The saved rescue arrangement is missing complete image provenance.');
  }
  return {
    kind: 'grid',
    schemaVersion: 1,
    rendererVersion: 'vibe-atlas-v1',
    id: rescue.gridId,
    actorId: rescue.actor.id,
    actor: rescue.actor.name,
    actorEn: rescue.actor.nameEn,
    actorAccentColor: rescue.actor.accentColor,
    vibe: rescue.vibe.label,
    vibeEn: rescue.vibe.labelEn,
    vibeEmoji: rescue.vibe.emoji,
    vibeSubtitle: rescue.vibe.subtitle,
    vibeSubtitleEn: rescue.vibe.subtitleEn,
    searchSpell: rescue.vibe.searchSpell,
    generationPrompt: `Operator Rescue Board ${rescue.receiptId} · exact saved arrangement from audit ${rescue.runId}.`,
    edition: {
      provider: 'actor-preflight-rescue',
      misprint: false,
      legendary: false,
    },
    capturedDate: rescue.arrangedAt.slice(0, 10),
    generatedAt: rescue.arrangedAt,
    savedAt: rescue.exportedAt,
    sourceRoute: '/admin#actor-preflight',
    intent: 'standard',
    editorial: {
      mode: 'compiled',
      compositionSize: 9,
      arrangement: 'creator-arranged',
    },
    images: rescue.candidates.map((candidate, gridPosition) => ({
      resultId: candidate.candidateId,
      imageUrl: proxiedImageUrl(candidate.thumbnail || ''),
      sourceUrl: candidate.link || candidate.thumbnail || '#',
      title: candidate.title || `${rescue.actor.name} · ${rescue.vibe.label}`,
      ...(candidate.source ? { publisher: candidate.source } : {}),
      ...(candidate.query ? { batchKey: candidate.query } : {}),
      gridPosition,
    })),
  };
}

function BlindVisualJudgments({run,isCurrent,busy,onSave}:{run:Run;isCurrent:boolean;busy:string;onSave:(occurrenceId:string,classification:string)=>void}) {
  const candidates=visualJudgmentCandidates(run);
  const receipts=run.humanVisualJudgments??EMPTY_RECORDS;
  const [activeIndex,setActiveIndex]=useState(0);
  useEffect(()=>setActiveIndex(0),[run.runId]);
  if(!candidates.length)return null;
  const judgedOccurrences=new Set(receipts.map((receipt:AnyRecord)=>receipt.judgmentToken??receipt.sourceOccurrenceId));
  const firstUnjudged=candidates.findIndex((item:AnyRecord)=>!judgedOccurrences.has(item.judgmentToken??item.occurrenceId));
  if(firstUnjudged<0)return null;
  const safeIndex=Math.min(activeIndex||firstUnjudged,candidates.length-1);
  const candidate=candidates[safeIndex];
  const occurrenceReceipts=receipts.filter((receipt:AnyRecord)=>(receipt.judgmentToken??receipt.sourceOccurrenceId)===(candidate.judgmentToken??candidate.occurrenceId));
  const working=busy===`visual-judgment:${candidate.judgmentToken??candidate.occurrenceId}`;
  return <section className={styles.visualJudgment} aria-label="Blind rejected thumbnail review">
    <div className={styles.visualJudgmentHeader}><div><h6>Blind visual judgment</h6><p>Judge only the image. Query, rank, proxy class, and system outcome are hidden here. Each choice creates a separate immutable human receipt and does not change production scoring.</p></div><span>{safeIndex+1}/{candidates.length} · {receipts.length} receipt{receipts.length===1?'':'s'}</span></div>
    <div className={styles.visualJudgmentStage}>
      <button type="button" className={styles.visualJudgmentNav} disabled={safeIndex===0} onClick={()=>setActiveIndex(index=>Math.max(0,index-1))}>Previous</button>
      <div className={styles.visualJudgmentImage}>{candidate.thumbnail?<img src={proxiedImageUrl(candidate.thumbnail)} alt="Rejected thumbnail for blind visual judgment"/>:<span className={styles.resultPlaceholder}>No image</span>}</div>
      <button type="button" className={styles.visualJudgmentNav} disabled={safeIndex===candidates.length-1} onClick={()=>setActiveIndex(index=>Math.min(candidates.length-1,index+1))}>Next</button>
    </div>
    <div className={styles.visualJudgmentChoices}>{VISUAL_JUDGMENTS.map(([value,label])=><button type="button" className={styles.buttonSecondary} key={value} disabled={!isCurrent||working} onClick={()=>onSave(candidate.judgmentToken??candidate.occurrenceId,value)}>{label}</button>)}</div>
    {occurrenceReceipts.length>0&&<div className={styles.visualJudgmentHistory}><strong>Saved human judgment</strong>{occurrenceReceipts.map((receipt:AnyRecord)=><span key={receipt.receiptId}>{receipt.classification} · {date(receipt.judgedAt)} · receipt {String(receipt.receiptId).slice(0,8)}</span>)}</div>}
    {!isCurrent&&<small className={styles.historicalNotice}>Historical and Legacy runs are view-only. Open the current audit to record a judgment.</small>}
  </section>;
}
