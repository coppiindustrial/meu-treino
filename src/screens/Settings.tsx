import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDialogs } from '../components/Dialogs';
import { GlassMenu } from '../components/Glass';
import { Icon, type IconName } from '../components/Icon';
import { BackButton, LoadingScreen, TopBar } from '../components/Layout';
import { RestPushSetting } from '../components/RestPushSetting';
import { Sheet } from '../components/Sheet';
import { exportBackup, importBackup } from '../lib/backup';
import { parseNum } from '../lib/format';
import { getProfile, saveProfile } from '../lib/repo';
import { useSyncState, type SyncStatus } from '../lib/sync';
import { hapticsEnabled, setHapticsEnabled } from '../lib/touch';

/** Descansos mais usados (em segundos); "Outro…" deixa digitar. */
const REST_OPTIONS = [30, 45, 60, 90, 120, 180];

const SYNC_VALUE: Record<SyncStatus, string> = {
  off: 'Desligado',
  signedout: 'Entrar',
  idle: 'Conectado',
  syncing: 'Sincronizando…',
  error: 'Com erro',
};

/** Tudo o que muda o jeito do app (aberto pela engrenagem do Perfil). */
export function Settings() {
  const profile = useLiveQuery(() => getProfile(), []);
  const sync = useSyncState();
  const { prompt, toast, confirm } = useDialogs();
  const [vibrate, setVibrate] = useState(hapticsEnabled);
  const [menu, setMenu] = useState<{ kind: 'rest' | 'body'; el: HTMLElement } | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!profile) return <LoadingScreen back="/perfil" />;

  const editRest = async () => {
    const v = await prompt({ title: 'Descanso padrão (segundos)', initial: String(profile.restSeconds), inputMode: 'numeric' });
    if (v === null) return;
    const n = parseNum(v);
    if (n !== null && n > 0) await saveProfile({ restSeconds: Math.round(n) });
  };

  const doExport = async () => {
    try {
      await exportBackup();
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return;
      toast('Não foi possível gerar o backup');
    }
  };

  const doImport = async (file: File | undefined) => {
    if (!file) return;
    const ok = await confirm({
      title: 'Importar este backup?',
      message: 'Os dados do arquivo serão juntados aos atuais. Quando o mesmo item existir nos dois, fica a versão mais recente.',
      confirmLabel: 'Importar',
    });
    if (!ok) return;
    try {
      const count = await importBackup(file);
      toast(`${count} itens importados`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Arquivo inválido');
    }
  };

  const tile = (icon: IconName, tone: string) => (
    <span className={`ico-tile ${tone}`}>
      <Icon name={icon} size={17} stroke={1.9} />
    </span>
  );
  const chev = <Icon name="next" size={18} color="var(--muted)" />;
  const restText = (sec: number) => (sec % 60 === 0 ? `${sec / 60} min` : sec > 60 ? `${Math.floor(sec / 60)} min ${sec % 60} s` : `${sec} s`);

  return (
    <main className="screen no-tabs">
      <TopBar left={<BackButton to="/perfil" />} title="Configurações" />

      <section className="stack">
        <span className="settings-label">Treino</span>
        <div className="list-group">
          <button type="button" className="list-item" aria-expanded={menu?.kind === 'rest'} onClick={(e) => setMenu({ kind: 'rest', el: e.currentTarget })}>
            {tile('timer', 't-orange')}
            <span className="grow">Descanso padrão</span>
            <span className="value">{restText(profile.restSeconds)}</span>
            {chev}
          </button>
          <RestPushSetting tile="t-pink" />
        </div>
      </section>

      <section className="stack">
        <span className="settings-label">Toque e desenhos</span>
        <div className="list-group">
          <button
            type="button"
            className="list-item"
            role="switch"
            aria-checked={vibrate}
            onClick={() => {
              const on = !vibrate;
              setHapticsEnabled(on);
              setVibrate(on);
            }}
          >
            {tile('vibrate', 't-purple')}
            <span className="grow">Vibrar ao tocar</span>
            <span className="switch" aria-hidden="true" aria-checked={vibrate}>
              <span />
            </span>
          </button>
          <button type="button" className="list-item" aria-expanded={menu?.kind === 'body'} onClick={(e) => setMenu({ kind: 'body', el: e.currentTarget })}>
            {tile('user', 't-blue')}
            <span className="grow">Corpo nos desenhos</span>
            <span className="value">{profile.body === 'female' ? 'Feminino' : 'Masculino'}</span>
            {chev}
          </button>
        </div>
      </section>

      <section className="stack">
        <span className="settings-label">Dados</span>
        <div className="list-group">
          <Link to="/perfil/nuvem" className="list-item">
            {tile(sync.status === 'idle' ? 'cloudCheck' : 'cloud', 't-green')}
            <span className="grow">Backup na nuvem</span>
            <span className="value" style={sync.status === 'error' ? { color: 'var(--danger)' } : undefined}>
              {SYNC_VALUE[sync.status]}
            </span>
            {chev}
          </Link>
          <button type="button" className="list-item" onClick={doExport}>
            {tile('download', 't-gray')}
            <span className="grow">Exportar backup</span>
            {chev}
          </button>
          <button type="button" className="list-item" onClick={() => fileRef.current?.click()}>
            {tile('upload', 't-gray')}
            <span className="grow">Importar backup</span>
            {chev}
          </button>
        </div>
      </section>

      <section className="stack">
        <span className="settings-label">Ajuda</span>
        <div className="list-group">
          <button type="button" className="list-item" onClick={() => setInstallOpen(true)}>
            {tile('phone', 't-gray')}
            <span className="grow">Instalar no iPhone</span>
            {chev}
          </button>
          <button type="button" className="list-item" onClick={() => setAboutOpen(true)}>
            {tile('info', 't-gray')}
            <span className="grow">Sobre o app</span>
            <span className="value">{__APP_VERSION__}</span>
            {chev}
          </button>
        </div>
      </section>

      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          void doImport(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <GlassMenu
        open={menu?.kind === 'rest'}
        anchor={menu?.el ?? null}
        onClose={() => setMenu(null)}
        align="right"
        width={260}
        label="Descanso padrão"
        options={[
          ...REST_OPTIONS.map((sec) => ({
            key: String(sec),
            label: restText(sec),
            checked: profile.restSeconds === sec,
            onSelect: () => void saveProfile({ restSeconds: sec }),
          })),
          {
            key: 'outro',
            label: 'Outro…',
            sub: REST_OPTIONS.includes(profile.restSeconds) ? undefined : restText(profile.restSeconds),
            checked: !REST_OPTIONS.includes(profile.restSeconds),
            onSelect: () => void editRest(),
          },
        ]}
      />
      <GlassMenu
        open={menu?.kind === 'body'}
        anchor={menu?.el ?? null}
        onClose={() => setMenu(null)}
        align="right"
        width={260}
        label="Corpo nos desenhos"
        options={(
          [
            ['male', 'Masculino'],
            ['female', 'Feminino'],
          ] as const
        ).map(([id, name]) => ({ key: id, label: name, checked: (profile.body ?? 'male') === id, onSelect: () => void saveProfile({ body: id }) }))}
      />

      <Sheet open={aboutOpen} onClose={() => setAboutOpen(false)} title="Sobre o app" center>
        <p className="sheet-message" style={{ lineHeight: 1.6 }}>
          Meu Treino · versão {__APP_VERSION__}
          <br />
          Animações: ExerciseDB
          <br />
          Fotos: free-exercise-db (domínio público)
          <br />
          Desenhos do corpo: react-native-body-highlighter (licença MIT)
        </p>
      </Sheet>
      <Sheet open={installOpen} onClose={() => setInstallOpen(false)} title="Instalar no iPhone">
        <ol className="steps">
          <li>
            <span className="n">1</span>
            <span>Abra este app no Safari (não funciona pelo Chrome no iPhone).</span>
          </li>
          <li>
            <span className="n">2</span>
            <span>Toque no botão Compartilhar (o quadrado com a seta para cima).</span>
          </li>
          <li>
            <span className="n">3</span>
            <span>Escolha “Adicionar à Tela de Início” e toque em Adicionar.</span>
          </li>
          <li>
            <span className="n">4</span>
            <span>Abra sempre pelo ícone novo: ele funciona em tela cheia e sem internet.</span>
          </li>
        </ol>
      </Sheet>
    </main>
  );
}
