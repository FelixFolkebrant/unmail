import { Check, Clock3, FileSearch, LoaderCircle, MapPin, Truck } from 'lucide-react';
import { type Case, isClosed } from '../../shared/types';

export function trackingPresentation(item: Case) {
  const stage = item.tracking?.stage || '';
  if (isClosed(item)) return { state: 'resolved', Icon: Check, label: 'Resolved' };
  if (/^ready for pickup$/i.test(stage)) return { state: 'ready', Icon: MapPin, label: stage };
  if (/shipped|shipping|transit|out for delivery/i.test(stage)) {
    return { state: 'shipping', Icon: Truck, label: stage };
  }
  if (/review/i.test(stage)) return { state: 'review', Icon: FileSearch, label: stage };
  if (/processing/i.test(stage)) return { state: 'processing', Icon: LoaderCircle, label: stage };
  return { state: 'ongoing', Icon: Clock3, label: stage || item.kind };
}

export function TrackingStatus({ item }: { item: Case }) {
  const { label, state } = trackingPresentation(item);
  return (
    <span className="tracking-status" data-state={state}>
      {label}
    </span>
  );
}

export function TrackingIcon({ item }: { item: Case }) {
  const { state, Icon } = trackingPresentation(item);
  const asset =
    state === 'ready' ? 'pin' : state === 'shipping' ? 'truck' : state === 'review' ? 'review' : null;
  return asset ? <img src={`/icons/pantheon/${asset}.svg`} alt="" /> : <Icon size={15} aria-hidden="true" />;
}

export function TrackingHistory({ item }: { item: Case }) {
  const { state } = trackingPresentation(item);
  const stages = item.tracking?.stages || [];
  const current = stages.indexOf(item.tracking?.stage || '');
  const ongoing = state !== 'ready' && state !== 'resolved';
  return (
    <span className="stage-track" data-state={state} aria-hidden="true">
      {stages.map((stage, index) => (
        <i
          key={stage}
          className={!ongoing || index < current ? 'reached' : index === current ? 'current' : ''}
        />
      ))}
      {current < 0 && <i className={ongoing ? 'current' : 'reached'} />}
      {ongoing && current >= stages.length - 1 && <i />}
    </span>
  );
}
