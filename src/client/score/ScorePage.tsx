import { useEffect, useRef, useState } from 'react';
import {
  afterBall,
  type Crease,
  isNamed,
  nextToName,
  rename,
  whoLeft,
  without,
} from '../../shared/crease';
import { closedBecause, type InningsView, type MatchView, overNumber } from '../../shared/match';
import {
  BALLS_PER_OVER,
  type BallEvent,
  type Extra,
  formatOvers,
  parseOvers,
  possibleDismissals,
  type Total,
} from '../../shared/scoring';
import { parseStream } from '../../shared/streams';
import { ballText, opponentOf, scoreText, situationText } from '../../shared/text';
import type { ScoringResponse } from '../../shared/updates';
import { ballColour } from '../ball';
import { Field, Form } from '../form';
import { MessagePage, SampleNotice } from '../Page';
import { teamStyle } from '../teams';
import {
  FIELDER_QUESTIONS,
  NextPlayer,
  Openers,
  Players,
  QUESTIONS,
  type Wicket,
  WicketPad,
} from './Players';
import { useScoring, withWaiting } from './useScoring';

const RUNS = [0, 1, 2, 3, 4, 6];
/** Rare. The game sometimes counts a boundary as 7, 8 or 9. */
const RARE_RUNS = [5, 7, 8, 9];
const EXTRAS: [Extra, string][] = [
  ['wide', 'Wide'],
  ['no-ball', 'No ball'],
  ['bye', 'Bye'],
  ['leg-bye', 'Leg bye'],
];
const NOBODY: Crease = { striker: '', partner: '', bowler: '' };

const isSecondInnings = ({ innings: [first, second] }: MatchView) => Boolean(second || first?.end);

/** Who was at the crease after each tap, newest last. Undo goes back through it. */
const creaseKey = (id: string, second: boolean) => `crease-${id}-${second ? 2 : 1}`;

/** Read again when the phone loads the page in the middle of an over. */
function readCreases(id: string, second: boolean, team: string | null): Crease[] {
  try {
    const saved = JSON.parse(localStorage.getItem(creaseKey(id, second)) ?? 'null');
    if (saved?.team === team && saved.creases.length > 0) return saved.creases;
  } catch {
    // Private browsing, or nothing useful was saved.
  }
  return [NOBODY];
}

function saveCreases(id: string, second: boolean, team: string | null, creases: Crease[]) {
  if (!team) return;
  try {
    localStorage.setItem(creaseKey(id, second), JSON.stringify({ team, creases }));
  } catch {
    // Private browsing. The names are only lost if the page loads again.
  }
}

/** What to do about a match that is over. A scorer only sees this while the score is still open. */
function whatNow(match: MatchView): string {
  if (match.confirmed) return 'To change it, open the result again in the admin area.';
  if (match.noResult) return 'To change it, take back the no result in the admin area.';
  if (match.status === 'super-over') return 'An admin adds the winner of the super over.';
  if (match.result && 'bySuperOver' in match.result) {
    return 'Changing the score removes the winner of the super over.';
  }
  return match.enteredAfter || !match.canUndo
    ? 'Set the score if this is not right. An admin confirms the result.'
    : 'Undo the last ball if this is not right. An admin confirms the result.';
}

const withoutLast = (creases: Crease[]) => (creases.length > 1 ? creases.slice(0, -1) : creases);

export function ScorePage({ id, token }: { id: string; token: string | undefined }) {
  const scoring = useScoring(id, token);
  const { data, failure } = scoring;
  useStayAwake();
  if (failure && !data) {
    return (
      <MessagePage title={failure.message}>
        {failure.status === 401 ? (
          <a href="/score">Ask to score</a>
        ) : (
          <button type="button" className="button" onClick={() => window.location.reload()}>
            Try again
          </button>
        )}
      </MessagePage>
    );
  }
  if (!data) return <MessagePage title="Loading the match" />;
  // A new innings starts with nobody at the crease.
  return <Scoring key={String(isSecondInnings(data.match))} data={data} scoring={scoring} />;
}

function Scoring({
  data: { sample, admin, match, scoredBy, squads },
  scoring: { refused, waiting, offline, send },
}: {
  data: ScoringResponse;
  scoring: ReturnType<typeof useScoring>;
}) {
  // Balls that have not arrived yet already say who is batting.
  const [battingFirst, setBattingFirst] = useState(waiting[0]?.team ?? null);
  const [extra, setExtra] = useState<Extra | null>(null);
  const [rare, setRare] = useState(false);
  const [wicket, setWicket] = useState(false);
  /** A wicket that is not saved yet, because the scorer is asked who took the catch. */
  const [fielding, setFielding] = useState<Wicket | null>(null);
  const [setting, setSetting] = useState(false);

  const [first, second] = match.innings;
  const isSecond = isSecondInnings(match);
  const saved = isSecond ? second : first;
  const team = isSecond && first ? opponentOf(match, first.team) : (first?.team ?? battingFirst);
  const [creases, setCreases] = useState(() => readCreases(match.id, isSecond, team));
  const target = isSecond ? (match.target ?? undefined) : undefined;
  const innings = isSecond ? 2 : 1;
  const mine = waiting.filter((update) => (update.innings ?? innings) === innings);
  const now = withWaiting(saved, mine, { overs: match.overs, target });
  const crease = creases.at(-1) ?? NOBODY;
  const nothingYet = !saved && mine.length === 0;
  const { batting = [], bowling = [] } = saved?.card ?? {};
  const hasNames = batting.length + bowling.length > 0;
  /**
   * Names are asked for before the first ball, and then as players come on. Someone who joins later
   * is asked too, if the match has names.
   */
  const [starting, setStarting] = useState(
    () => !creases.some(isNamed) && (nothingYet || hasNames),
  );
  // Balls that were refused never happened, so nobody changed ends.
  const handled = useRef<typeof refused>(null);
  const restore = useRef(() => {});
  const problem = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!refused || refused === handled.current) return;
    handled.current = refused;
    problem.current?.scrollIntoView({ block: 'center' });
    const events = refused.lost.filter(({ event }) => event.type !== 'take-over');
    if (events[0]?.event.type === 'undo') return restore.current();
    // A correction from before the first ball of the chase belongs to the innings before.
    const here = second ? 0 : events.findIndex((update) => (update.innings ?? innings) === innings);
    const before = here < 0 ? events.length : here;
    if (before > 0 && first) {
      const old = readCreases(match.id, false, first.team);
      saveCreases(match.id, false, first.team, old.slice(0, Math.max(1, old.length - before)));
    }
    setCreases((old) => old.slice(0, Math.max(1, old.length - (events.length - before))));
  }, [refused, second, first, innings, match.id]);
  useEffect(
    () => saveCreases(match.id, isSecond, team, creases),
    [match.id, isSecond, team, creases],
  );
  const someoneElse = scoredBy && !scoredBy.you ? scoredBy.name : null;
  const closed = closedBecause(match);

  if (closed && (!admin || !team || match.confirmed)) {
    return (
      <MessagePage title={match.teams.join(' v ')}>
        {sample && <SampleNotice />}
        {match.innings.map((entry) => (
          <p key={entry.team}>
            {entry.team} <strong>{scoreText(entry)}</strong> in {formatOvers(entry.balls)} overs
          </p>
        ))}
        <p>{situationText(match)}</p>
        <p>{admin ? whatNow(match) : closed}</p>
        <a href={`/match/${match.id}`}>See the match page</a>
        {admin ? (
          <a href={`/admin/match/${match.id}`}>Open it in the admin area</a>
        ) : (
          <a href="/score">Matches</a>
        )}
      </MessagePage>
    );
  }
  if (!team) {
    return (
      <MessagePage title={match.teams.join(' v ')}>
        {sample && <SampleNotice />}
        <p>Who is batting first?</p>
        <div className="buttons">
          {match.teams.map((name) => (
            <button
              key={name}
              type="button"
              className="button"
              onClick={() => {
                setBattingFirst(name);
                setCreases(readCreases(match.id, false, name));
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <a href={`/match/${match.id}`}>See the match page</a>
      </MessagePage>
    );
  }

  const over = now.end !== null || match.status === 'finished' || match.status === 'super-over';
  const squad = team === match.teams[0] ? squads : ([squads[1], squads[0]] as const);
  const named = (name: string) => name.trim() || undefined;
  const out = [
    ...batting.filter((entry) => entry.out).map(({ name }) => name),
    ...mine.flatMap(({ event }) => (event.type === 'ball' ? whoLeft(event) : [])),
  ];
  // Without a squad, whoever bowled before can be chosen again.
  const bowled = [...bowling.map(({ name }) => name), ...creases.map((entry) => entry.bowler)];
  const caught = batting.flatMap(({ fielder }) => fielder ?? []);
  const bowlers = squad[1].length > 0 ? squad[1] : bowled;
  const fielders = [...bowlers, ...(squad[1].length > 0 ? [] : caught)];
  const next = nextToName(creases, squad[0], bowlers, out);
  const change = (crease: Crease) => setCreases((old) => rename(old, crease));
  /** The answer to a question. Any other question stays. */
  const answer = (crease: Crease) => setCreases((old) => [...old.slice(0, -1), crease]);
  const notBattingFirst = match.innings.length === 0 && waiting.length === 0 && (
    <button
      type="button"
      className="pad-cancel"
      onClick={() => {
        setBattingFirst(null);
        setCreases([NOBODY]);
      }}
    >
      {team} are not batting first
    </button>
  );

  function tap(runs: number, out?: Omit<Wicket, 'runs'> & { fielder?: string }) {
    if (!team) return;
    const event: BallEvent = {
      type: 'ball',
      runs,
      ...(extra && { extra }),
      ...(out && {
        wicket: true,
        howOut: out.howOut,
        fielder: out.fielder,
        ...(out.partner && { partnerOut: true, out: named(crease.partner) }),
      }),
      batter: named(crease.striker),
      bowler: named(crease.bowler),
    };
    setCreases((old) => [...old, afterBall(crease, event, now.balls)]);
    send({ innings, team, event });
    clearPad();
  }

  /** Drops a half entered ball. The score may have moved past it, and it must not count twice. */
  function clearPad() {
    setExtra(null);
    setRare(false);
    setWicket(false);
    setFielding(null);
  }

  /** Asks for the fielder only when the scorer is naming players. */
  function saveWicket(out: Wicket) {
    const asks = out.howOut && FIELDER_QUESTIONS[out.howOut] && isNamed(crease);
    if (asks) setFielding(out);
    else tap(out.runs, out);
  }

  const status = offline
    ? `No connection, ${waiting.length} waiting`
    : waiting.length > 0
      ? 'Saving'
      : 'Saved';
  const stream = parseStream(match.streams[team]);
  const chips = now.thisOver.slice(-8);
  const doing = EXTRAS.find(([key]) => key === extra)?.[1].toLowerCase();
  const freeHit = now.freeHit;

  return (
    <div className="scoring" style={teamStyle(team)}>
      {sample && <SampleNotice />}
      <header className="scoring-header">
        <div className="scoring-top">
          <a href="/score">Matches</a>
          <span role="status">{status}</span>
        </div>
        <div className="scoring-score">
          <div>
            <h1>{team}</h1>
            <p className="scoring-runs">{scoreText(now)}</p>
          </div>
          <p>
            <strong>{formatOvers(now.balls)}</strong>
            {target !== undefined && !now.end
              ? `Need ${target - now.runs} from ${match.overs * 6 - now.balls}`
              : `of ${match.overs} overs`}
          </p>
        </div>
      </header>

      {refused && (
        <p className="problem" role="alert" ref={problem}>
          {refused.message}
        </p>
      )}
      {someoneElse ? (
        <section className="panel">
          <p>{someoneElse} is scoring this match.</p>
          <button
            type="button"
            className="button"
            onClick={() => {
              // Whoever was there when this page last scored may be out by now.
              clearPad();
              setCreases([NOBODY]);
              setStarting(nothingYet || hasNames);
              send({ takeOver: true, event: { type: 'take-over' } });
            }}
          >
            Take over
          </button>
        </section>
      ) : (
        <>
          {isSecond && first && now.balls === 0 && now.runs === 0 && !over && (
            <p className="panel">
              {first.team} finished on {scoreText(first)}. {team} are batting now.
            </p>
          )}
          {over ? (
            <section className="panel">
              <h2>{situationText(match) ?? 'The innings is over'}</h2>
              <p>{whatNow(match)}</p>
            </section>
          ) : starting ? (
            <Openers
              late={!nothingYet}
              crease={crease}
              batting={without(squad[0], out)}
              bowling={squad[1]}
              onChange={change}
              onStart={() => setStarting(false)}
              onSkip={() => {
                answer(NOBODY);
                setStarting(false);
              }}
            >
              {notBattingFirst}
            </Openers>
          ) : next ? (
            <NextPlayer
              key={`${next.place}-${creases.length}`}
              question={QUESTIONS[next.place]}
              names={next.names}
              typing={squad[next.place === 'bowler' ? 1 : 0].length === 0}
              onName={(name) => answer({ ...crease, [next.place]: name })}
              onSkip={() => answer({ ...crease, skipped: [...(crease.skipped ?? []), next.place] })}
            />
          ) : fielding?.howOut ? (
            <NextPlayer
              key="fielder"
              question={FIELDER_QUESTIONS[fielding.howOut] ?? ''}
              // The bowler can take a catch or run someone out, but not make a stumping.
              names={without(fielders, fielding.howOut === 'stumped' ? [crease.bowler] : [])}
              typing={squad[1].length === 0}
              onName={(fielder) => tap(fielding.runs, { ...fielding, fielder })}
              onSkip={() => tap(fielding.runs, fielding)}
            >
              <button
                type="button"
                className="pad-cancel"
                onClick={() => {
                  setFielding(null);
                  setWicket(false);
                }}
              >
                Not a wicket
              </button>
            </NextPlayer>
          ) : (
            <>
              <section className="scoring-over" aria-label={`Over ${overNumber(now)}`}>
                {chips.length === 0 && <span className="quiet">Over {overNumber(now)}</span>}
                {chips.map((ball, i) => (
                  <span key={`${i}-${ballText(ball)}`} className={`chip ${ballColour(ball)}`}>
                    {ballText(ball)}
                  </span>
                ))}
              </section>
              {freeHit && (
                <p className="free-hit" role="status">
                  Free hit. The batter can only be run out.
                </p>
              )}
              <section className="pad" aria-label="What happened">
                {wicket ? (
                  <WicketPad
                    key={extra ?? ''}
                    crease={crease}
                    possible={possibleDismissals(extra ?? undefined, freeHit)}
                    onSave={saveWicket}
                    onCancel={() => setWicket(false)}
                  />
                ) : (
                  <>
                    <h2>{doing ? `Runs with the ${doing}` : 'Runs on this ball'}</h2>
                    {!rare && (extra === 'wide' || extra === 'no-ball') && (
                      <p className="quiet">
                        The 1 for the {doing} is already counted. Tap 0 if there was nothing more.
                      </p>
                    )}
                    <div className="pad-runs">
                      {(rare ? RARE_RUNS : RUNS).map((runs) => (
                        <button
                          key={runs}
                          type="button"
                          className={`pad-run ${ballColour({ type: 'ball', runs })}`}
                          onClick={() => tap(runs)}
                        >
                          {runs}
                        </button>
                      ))}
                      {!rare && (
                        <button
                          type="button"
                          className="pad-run"
                          aria-label="5 or more"
                          onClick={() => setRare(true)}
                        >
                          5+
                        </button>
                      )}
                    </div>
                    {rare && (
                      <>
                        <p className="quiet">
                          The game sometimes counts a boundary as 7, 8 or 9. Tap what its total went
                          up by
                          {extra === 'wide' || extra === 'no-ball'
                            ? `, without the 1 for the ${doing}`
                            : ''}
                          .
                        </p>
                        <button type="button" className="pad-cancel" onClick={() => setRare(false)}>
                          Back to 0 to 6
                        </button>
                      </>
                    )}
                  </>
                )}
                <p className="quiet">
                  {wicket
                    ? 'Was it also one of these?'
                    : 'One of these? Tap it first, then the runs.'}
                </p>
                <div className="pad-extras">
                  {EXTRAS.map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={ballColour({ type: 'ball', runs: 0, extra: key })}
                      aria-pressed={extra === key}
                      onClick={() => setExtra(extra === key ? null : key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {notBattingFirst}
                {!wicket && (
                  <button
                    type="button"
                    className="pad-wicket ball-wicket"
                    onClick={() => setWicket(true)}
                  >
                    Wicket
                  </button>
                )}
              </section>
            </>
          )}
          <div className="scoring-tools">
            <button
              type="button"
              disabled={waiting.length > 0 || match.innings.length === 0}
              onClick={() => {
                clearPad();
                // Before the first ball of the chase, this takes back the last one of the innings
                // before it.
                if (isSecond && first && !second) {
                  const before = readCreases(match.id, false, first.team);
                  restore.current = () => saveCreases(match.id, false, first.team, before);
                  saveCreases(match.id, false, first.team, withoutLast(before));
                } else {
                  restore.current = () => setCreases(creases);
                  setCreases(withoutLast);
                }
                send({ event: { type: 'undo' } });
              }}
            >
              Undo last ball
            </button>
            <button type="button" aria-expanded={setting} onClick={() => setSetting(!setting)}>
              Set the score
            </button>
          </div>
          {setting && (
            <SetScore
              now={now}
              team={team}
              before={isSecond ? first : undefined}
              overs={match.overs}
              onSave={(event, earlier) => {
                clearPad();
                // Undo takes back one of these for each event. Before the first ball of the chase,
                // it takes back the innings before.
                if (isSecond && first && !second && mine.length === 0 && earlier) {
                  const old = readCreases(match.id, false, first.team);
                  saveCreases(match.id, false, first.team, [...old, old.at(-1) ?? NOBODY]);
                } else setCreases((old) => [...old, crease]);
                if (earlier && first) send({ innings: 1, team: first.team, event });
                else send({ innings, team, event });
                setSetting(false);
              }}
            />
          )}
          {!over && !starting && (
            <Players crease={crease} batting={squad[0]} bowling={squad[1]} onChange={change} />
          )}
          {stream && (
            <a className="stream-link" href={stream.url} target="_blank" rel="noreferrer">
              <span>Watch {team} bat</span>
              <span>{stream.site}</span>
            </a>
          )}
        </>
      )}
      <a className="to-match" href={`/match/${match.id}`}>
        See the match page
      </a>
    </div>
  );
}

function SetScore({
  now,
  team,
  before,
  overs: allOvers,
  onSave,
}: {
  now: Total;
  team: string;
  /** The innings before this one, which can still be corrected. */
  before: InningsView | undefined;
  overs: number;
  onSave: (
    event:
      | { type: 'set'; runs: number; wickets: number; balls: number; correction: true }
      | { type: 'end' },
    earlier: boolean,
  ) => void;
}) {
  const [earlier, setEarlier] = useState(false);
  const [runs, setRuns] = useState(String(now.runs));
  const [wickets, setWickets] = useState(String(now.wickets));
  const [overs, setOvers] = useState(formatOvers(now.balls));
  const choose = (next: boolean) => {
    const score = next && before ? before : now;
    setEarlier(next);
    setRuns(String(score.runs));
    setWickets(String(score.wickets));
    setOvers(formatOvers(score.balls));
  };
  const fields = [
    ['Runs', runs, setRuns, '\\d+'],
    ['Wickets', wickets, setWickets, '10|\\d'],
    ['Overs', overs, setOvers, '\\d+(\\.[0-5])?'],
  ] as const;
  return (
    <section className="panel">
      <Form
        submit="Save the score"
        onSubmit={async () =>
          onSave(
            {
              type: 'set',
              runs: Number(runs),
              wickets: Number(wickets),
              balls: parseOvers(overs),
              correction: true,
            },
            earlier,
          )
        }
      >
        {before && (
          <Field label="Innings">
            {(id) => (
              <select
                id={id}
                value={earlier ? 'earlier' : 'now'}
                onChange={(event) => choose(event.target.value === 'earlier')}
              >
                <option value="now">{team}</option>
                <option value="earlier">{before.team}</option>
              </select>
            )}
          </Field>
        )}
        <div className="three">
          {fields.map(([label, value, set, pattern]) => (
            <Field key={label} label={label}>
              {(id) => (
                <input
                  id={id}
                  required
                  inputMode={label === 'Overs' ? 'decimal' : 'numeric'}
                  pattern={pattern}
                  autoComplete="off"
                  value={value}
                  onChange={(event) => set(event.target.value)}
                />
              )}
            </Field>
          ))}
        </div>
      </Form>
      {now.balls > 0 && !earlier && (
        <button
          type="button"
          className="button plain"
          onClick={() => onSave({ type: 'end' }, false)}
        >
          {now.balls >= allOvers * BALLS_PER_OVER - 1
            ? 'The innings is over'
            : 'All out, the innings is over'}
        </button>
      )}
    </section>
  );
}

/** Keeps the phone's screen on while scoring, where the browser allows it. */
function useStayAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    const hold = async () => {
      if (document.hidden) return;
      lock = await navigator.wakeLock?.request('screen').catch(() => undefined);
    };
    void hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      document.removeEventListener('visibilitychange', hold);
      void lock?.release();
    };
  }, []);
}
