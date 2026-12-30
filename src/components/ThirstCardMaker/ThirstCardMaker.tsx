import { useMemo, useRef, useState } from 'react';
import type React from 'react';
import type { StarOfDayData } from '../../hooks/useStarOfDay';
import { buildExportPayload } from '../../utils/exportCanvas';
import { shareOrDownloadThirstCard } from '../../utils/thirstCardCanvas';
import { useLocale } from '../../i18n/LocaleProvider';
import { FocusImg } from '../FocusImg/FocusImg';
import styles from './ThirstCardMaker.module.css';

interface ThirstCardMakerProps {
  rawData: StarOfDayData;
  disabled?: boolean;
  onShareComplete?: () => void;
}

const proxied = (url: string) => (url.startsWith('/.netlify/functions/image-proxy?')
  ? url
  : `/.netlify/functions/image-proxy?url=${encodeURIComponent(url)}`);

/** Pick one photo from today's nine and turn it into a Thirst Trap Trading Card. */
export const ThirstCardMaker: React.FC<ThirstCardMakerProps> = ({ rawData, disabled = false, onShareComplete }) => {
  const { t } = useLocale();
  const results = useMemo(() => (buildExportPayload(rawData).chosen?.results ?? []).slice(0, 12), [rawData]);
  const [heroIndex, setHeroIndex] = useState(0);
  const [busyAction, setBusyAction] = useState<'share' | 'download' | null>(null);
  // Stays on screen until the next action or photo change; printing can take several seconds.
  const [status, setStatus] = useState<{ kind: 'printing' | 'done' | 'error'; message: string } | null>(null);
  const busy = busyAction !== null;
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  if (results.length === 0) return null;

  // Radio group with a roving tab stop: Tab enters once, arrow keys move.
  const onOptionKey = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + results.length) % results.length;
    choose(next);
    optionRefs.current[next]?.focus();
  };

  const choose = (index: number) => {
    setHeroIndex(index);
    // A finished or failed print describes the previous photo; a print in progress keeps its message.
    setStatus(current => (current?.kind === 'printing' ? current : null));
  };

  const make = async (action: 'share' | 'download') => {
    if (busy) return;
    const photo = heroIndex + 1;
    setBusyAction(action);
    setStatus({
      kind: 'printing',
      message: t(`Printing photo ${photo}… this takes a few seconds.`, `正在印制第 ${photo} 张……需要几秒钟。`),
    });
    try {
      const outcome = await shareOrDownloadThirstCard(rawData, { heroIndex }, action);
      setStatus({
        kind: 'done',
        message: outcome === 'shared'
          ? t(`Photo ${photo} shared ✓ Pick another photo to print another card.`, `第 ${photo} 张已分享 ✓ 再选一张，可以继续印卡。`)
          : t(`Photo ${photo} downloaded ✓ Pick another photo to print another card.`, `第 ${photo} 张已下载 ✓ 再选一张，可以继续印卡。`),
      });
      if (outcome === 'shared') onShareComplete?.();
    } catch (error) {
      setStatus({
        kind: 'error',
        message: error instanceof Error ? error.message : t('The card could not be made. Try again.', '卡片生成失败，请重试。'),
      });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <section className={styles.maker} aria-labelledby="thirst-card-maker-title">
      <h3 id="thirst-card-maker-title">{t('♡ Make a Thirst Card', '♡ 做一张心动集换卡')}</h3>
      <p>{t('Pick your favourite photo from today’s nine. The card gets the vibe’s thirst stats, moves and today’s rarity.', '从今日九张中选出你最爱的一张，卡片会带上这个氛围的心动数值、招式和今日稀有度。')}</p>
      <div className={styles.picker} role="radiogroup" aria-label={t('Card photo', '卡片图片')}>
        {results.map((result, index) => (
          <button
            key={`${result.thumbnail}:${index}`}
            type="button"
            role="radio"
            aria-checked={heroIndex === index}
            tabIndex={heroIndex === index ? 0 : -1}
            ref={element => { optionRefs.current[index] = element; }}
            onKeyDown={event => onOptionKey(event, index)}
            aria-label={t(`Photo ${index + 1}`, `第 ${index + 1} 张`)}
            className={styles.option}
            onClick={() => choose(index)}
          >
            <FocusImg src={proxied(result.thumbnail)} focusSource={result.thumbnail} alt="" loading="lazy" />
            {heroIndex === index && <span className={styles.check} aria-hidden="true">♥</span>}
          </button>
        ))}
      </div>
      <p className={styles.selection}>
        {t(`Photo ${heroIndex + 1} of ${results.length} selected. Tap another to switch.`, `已选第 ${heroIndex + 1} 张，共 ${results.length} 张。点其他图片即可更换。`)}
      </p>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} disabled={busy || disabled} aria-busy={busyAction === 'share'} onClick={() => void make('share')}>
          {busyAction === 'share' ? t('Printing…', '印制中……') : t('Share Thirst Card', '分享心动集换卡')}
        </button>
        <button type="button" className={styles.secondary} disabled={busy || disabled} aria-busy={busyAction === 'download'} onClick={() => void make('download')}>
          {busyAction === 'download' ? t('Printing…', '印制中……') : t('Download Thirst Card', '下载心动集换卡')}
        </button>
      </div>
      {status && (
        <p className={`${styles.status} ${styles[status.kind]}`} role={status.kind === 'error' ? 'alert' : 'status'}>
          {status.kind === 'printing' && <span className={styles.spinner} aria-hidden="true" />}
          {status.message}
        </p>
      )}
    </section>
  );
};
