import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDialogs } from '../components/Dialogs';
import { GlassMenu, GlassPopover, PhotoMenu } from '../components/Glass';
import { Icon, type IconName } from '../components/Icon';
import { LoadingScreen } from '../components/Layout';
import { db } from '../lib/db';
import { dayMonth, num, parseNum, sessionMinutes } from '../lib/format';
import { compressImage } from '../lib/images';
import { getProfile, saveProfile } from '../lib/repo';
import { countRecords, doneSessions } from '../lib/stats';

const GOALS = ['Hipertrofia', 'Força', 'Emagrecer', 'Condicionamento', 'Saúde'];

/** Iniciais do nome para o círculo sem foto: "Leonardo May Coppi" → "LC". */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}

/** Linha da lista com o ícone num quadradinho colorido. */
function Row({
  icon,
  tone,
  label,
  value,
  to,
  onClick,
  expanded,
}: {
  icon: IconName;
  tone: string;
  label: string;
  value?: string;
  to?: string;
  onClick?: (el: HTMLElement) => void;
  expanded?: boolean;
}) {
  const body = (
    <>
      <span className={`ico-tile ${tone}`}>
        <Icon name={icon} size={17} stroke={1.9} />
      </span>
      <span className="grow ellipsis">{label}</span>
      {value && <span className="value">{value}</span>}
      <Icon name="next" size={18} color="var(--muted)" />
    </>
  );
  if (to) {
    return (
      <Link to={to} className="list-item">
        {body}
      </Link>
    );
  }
  return (
    <button type="button" className="list-item" aria-expanded={expanded} onClick={(e) => onClick?.(e.currentTarget)}>
      {body}
    </button>
  );
}

/** Perfil: foto e nome lado a lado, três números e os seus dados em grupos (os ajustes do app ficam em Configurações). */
export function Profile() {
  const profile = useLiveQuery(() => getProfile(), []);
  const stats = useLiveQuery(async () => {
    const sessions = await doneSessions();
    const minutes = sessions.reduce((sum, s) => sum + (sessionMinutes(s.startedAt, s.endedAt) ?? 0), 0);
    const bodies = (await db.bodyEntries.filter((b) => !b.deleted && b.weight !== null).toArray()).sort((a, b) => (a.date < b.date ? 1 : -1));
    return {
      count: sessions.length,
      // doneSessions vem do mais novo para o mais antigo: o último é o primeiro treino.
      since: sessions.length > 0 ? sessions[sessions.length - 1].date : null,
      minutes,
      records: await countRecords(),
      weight: bodies[0]?.weight ?? null,
    };
  }, []);
  const { prompt, toast } = useDialogs();
  const [menu, setMenu] = useState<{ kind: 'goal' | 'week' | 'body' | 'photo'; el: HTMLElement } | null>(null);

  if (!profile) return <LoadingScreen tabs />;

  const editName = async () => {
    const v = await prompt({ title: 'Seu nome', initial: profile.name, label: 'Nome' });
    if (v !== null) await saveProfile({ name: v.trim() });
  };
  const editHeight = async () => {
    const v = await prompt({ title: 'Altura (cm)', initial: profile.heightCm ? String(profile.heightCm) : '', inputMode: 'numeric' });
    if (v !== null) await saveProfile({ heightCm: parseNum(v) });
  };
  const otherGoal = async () => {
    const v = await prompt({ title: 'Objetivo', initial: GOALS.includes(profile.goal) ? '' : profile.goal, placeholder: 'Ganhar resistência' });
    if (v !== null) await saveProfile({ goal: v.trim() });
  };
  const setPhoto = async (f: File) => {
    try {
      // Pequena (256 px): quase não ocupa espaço no backup.
      await saveProfile({ photo: await compressImage(f, 256, 0.8) });
    } catch {
      toast('Não foi possível usar essa foto');
    }
  };
  const open = (kind: 'goal' | 'week' | 'body' | 'photo') => (el: HTMLElement) => setMenu({ kind, el });
  const close = () => setMenu(null);

  const count = stats?.count ?? 0;
  const minutes = stats?.minutes ?? 0;
  const hoursText = minutes >= 60 ? `${Math.round(minutes / 60)} h` : `${minutes} min`;
  const ini = initials(profile.name);

  return (
    <main className="screen">
      <header className="tab-head">
        <h1 className="h1">Perfil</h1>
        <Link to="/perfil/configuracoes" className="glass circle" aria-label="Configurações">
          <Icon name="gear" size={21} />
        </Link>
      </header>

      {/* Foto e nome lado a lado; tocar na foto abre o menu de vidro (câmera ou fototeca). */}
      <section className="pf-head">
        <button
          type="button"
          className="pf-avatar"
          aria-label={profile.photo ? 'Trocar foto' : 'Colocar foto'}
          aria-expanded={menu?.kind === 'photo'}
          onClick={(e) => open('photo')(e.currentTarget)}
        >
          {profile.photo ? <img src={profile.photo} alt="" /> : ini ? <span>{ini}</span> : <Icon name="user" size={34} />}
          <span className="pf-cam" aria-hidden="true">
            <Icon name="camera" size={14} stroke={2} />
          </span>
        </button>
        <div className="pf-who">
          <span className="pf-name ellipsis">{profile.name || 'Seu nome'}</span>
          <span className="small muted">{stats?.since ? `Treinando desde ${dayMonth(stats.since)}` : 'Nenhum treino ainda'}</span>
          <button type="button" className="glass pill pf-edit" onClick={editName}>
            <Icon name="pencil" size={15} stroke={2} /> Editar nome
          </button>
        </div>
      </section>

      <div className="pf-nums">
        <div>
          <b>{count}</b>
          <span>{count === 1 ? 'treino' : 'treinos'}</span>
        </div>
        <div>
          <b>{stats?.records ?? 0}</b>
          <span>{stats?.records === 1 ? 'recorde' : 'recordes'}</span>
        </div>
        <div>
          <b>{hoursText}</b>
          <span>de treino</span>
        </div>
      </div>

      <section className="stack">
        <span className="settings-label">Você</span>
        <div className="list-group">
          <Row icon="target" tone="t-blue" label="Objetivo" value={profile.goal || '—'} expanded={menu?.kind === 'goal'} onClick={open('goal')} />
          <Row
            icon="calendar"
            tone="t-green"
            label="Meta semanal"
            value={`${profile.weeklyGoal} ${profile.weeklyGoal === 1 ? 'dia' : 'dias'}`}
            expanded={menu?.kind === 'week'}
            onClick={open('week')}
          />
          <Row icon="ruler" tone="t-orange" label="Altura" value={profile.heightCm ? `${num(profile.heightCm / 100, 2)} m` : '—'} onClick={editHeight} />
          <Row icon="weight" tone="t-purple" label="Peso e medidas" value={stats?.weight != null ? `${num(stats.weight, 1)} kg` : undefined} to="/progresso?aba=corpo" />
        </div>
      </section>

      <section className="stack">
        <span className="settings-label">Treinos</span>
        <div className="list-group">
          <Row icon="clock" tone="t-blue" label="Histórico" value={count > 0 ? String(count) : undefined} to="/historico" />
          <Row icon="book" tone="t-gray" label="Biblioteca de exercícios" to="/exercicios" />
        </div>
      </section>

      <section className="stack">
        <span className="settings-label">App</span>
        <div className="list-group">
          <Row
            icon="user"
            tone="t-pink"
            label="Corpo nos desenhos"
            value={profile.body === 'female' ? 'Feminino' : 'Masculino'}
            expanded={menu?.kind === 'body'}
            onClick={open('body')}
          />
          <Row icon="gear" tone="t-gray" label="Configurações" to="/perfil/configuracoes" />
        </div>
      </section>

      <GlassMenu
        open={menu?.kind === 'goal'}
        anchor={menu?.el ?? null}
        onClose={close}
        align="right"
        width={260}
        label="Objetivo"
        options={[
          ...GOALS.map((g) => ({ key: g, label: g, checked: profile.goal === g, onSelect: () => void saveProfile({ goal: g }) })),
          {
            key: 'outro',
            label: 'Outro…',
            sub: !GOALS.includes(profile.goal) && profile.goal ? profile.goal : undefined,
            checked: !!profile.goal && !GOALS.includes(profile.goal),
            onSelect: () => void otherGoal(),
          },
        ]}
      />
      <GlassPopover open={menu?.kind === 'week'} anchor={menu?.el ?? null} onClose={close} align="right" width="anchor" label="Meta semanal">
        <div className="pf-week">
          <span className="pf-week-title">Dias com treino por semana</span>
          <div className="pf-days">
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <button
                key={n}
                type="button"
                className={n === profile.weeklyGoal ? 'on' : ''}
                aria-pressed={n === profile.weeklyGoal}
                onClick={() => {
                  void saveProfile({ weeklyGoal: n });
                  setTimeout(close, 220);
                }}
              >
                {n}
              </button>
            ))}
          </div>
          <span className="pf-week-note">Usada no "Sua semana" do Início.</span>
        </div>
      </GlassPopover>
      <GlassMenu
        open={menu?.kind === 'body'}
        anchor={menu?.el ?? null}
        onClose={close}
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
      <PhotoMenu
        open={menu?.kind === 'photo'}
        anchor={menu?.el ?? null}
        onClose={close}
        align="left"
        capture="user"
        onFile={(f) => void setPhoto(f)}
        onRemove={profile.photo ? () => void saveProfile({ photo: null }) : undefined}
      />
    </main>
  );
}
