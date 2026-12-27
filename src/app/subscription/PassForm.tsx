import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { enterPass } from '../../subscription/subscriptionStore.ts';

/** For the web: on an iPhone the installed app doesn't see what a link opened in Safari has stored. */
export function PassForm({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [refused, setRefused] = useState(false);
  return (
    <form
      className="pass-form"
      onSubmit={(e) => {
        e.preventDefault();
        void enterPass(text).then((ok) => {
          if (ok) onDone();
          else setRefused(true);
        });
      }}
    >
      <label>
        <span>{t('subscription.pass')}</span>
        <input value={text} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={(e) => { setText(e.target.value); setRefused(false); }} />
      </label>
      <button type="submit" disabled={!text.trim()}>{t('subscription.passUse')}</button>
      {refused && <p className="paywall-error" role="alert">{t('subscription.passRefused')}</p>}
    </form>
  );
}
