import './score.css';
import { useCallback, useEffect, useState } from 'react';
import type { MatchesResponse } from '../../shared/api';
import type { MatchView } from '../../shared/match';
import { scoreText, situationText } from '../../shared/text';
import type { SourceView } from '../../shared/updates';
import { Field, Form } from '../form';
import { matchesToScore } from '../matchList';
import { MessagePage, SampleNotice } from '../Page';
import { RequestError, request } from '../request';
import { readToken, saveToken } from './access';
import { ScorePage } from './ScorePage';

export default function ScoreApp() {
  const [token, setToken] = useState(readToken);
  const id = /^\/score\/(\d+)\/?$/.exec(window.location.pathname)?.[1];
  useEffect(() => {
    document.title = 'Scoring, SPL Live';
  }, []);
  if (id) return <ScorePage id={id} token={token} />;
  if (!token) {
    return (
      <AskToScore
        onAsked={(next) => {
          saveToken(next);
          setToken(next);
        }}
      />
    );
  }
  return (
    <Scorer
      token={token}
      onForget={() => {
        saveToken(null);
        setToken(undefined);
      }}
    />
  );
}

function AskToScore({ onAsked }: { onAsked: (token: string) => void }) {
  const [name, setName] = useState('');
  return (
    <MessagePage title="Score a match">
      <p>
        Watch a match and tap the runs as they happen. You need no account on this site. An admin
        checks with you on SPL before letting you in.
      </p>
      <Form
        submit="Ask to score"
        onSubmit={async () => {
          const { token } = await request<{ token: string }>('POST', '/api/scorers', { name });
          onAsked(token);
        }}
      >
        <Field label="Your SPL username" hint="The one you use on splgaming.com. Not your email.">
          {(field) => (
            <input
              id={field}
              required
              maxLength={40}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
      </Form>
    </MessagePage>
  );
}

function Scorer({ token, onForget }: { token: string; onForget: () => void }) {
  const [source, setSource] = useState<SourceView | null>(null);
  const [problem, setProblem] = useState<RequestError | null>(null);
  const check = useCallback(async () => {
    try {
      setSource(await request<SourceView>('GET', '/api/me', undefined, token));
      setProblem(null);
    } catch (error) {
      if (error instanceof RequestError) setProblem(error);
      else throw error;
    }
  }, [token]);
  const waiting = source?.status === 'requested';
  useEffect(() => {
    void check();
    if (!waiting) return;
    const timer = window.setInterval(check, 15_000);
    return () => window.clearInterval(timer);
  }, [check, waiting]);

  const askAgain = (
    <button type="button" className="button" onClick={onForget}>
      Ask to score
    </button>
  );
  if (problem?.status === 401) {
    return (
      <MessagePage title="You cannot score with this link">
        <p>It is wrong or too old, or an admin did not approve your request.</p>
        {askAgain}
      </MessagePage>
    );
  }
  if (!source) return <MessagePage title={problem?.message ?? 'Loading'} />;
  if (source.status === 'off') {
    return (
      <MessagePage title="You can no longer score">
        <p>An admin switched this link off.</p>
        {askAgain}
      </MessagePage>
    );
  }
  if (waiting) {
    return (
      <MessagePage title={`Thanks, ${source.name}`}>
        <p>
          Your code is <strong>{source.code}</strong>. An admin will ask you for it on SPL before
          letting you in.
        </p>
        <p>Leave this page open, or come back to it later.</p>
      </MessagePage>
    );
  }
  return <ChooseMatch name={source.name} />;
}

function ChooseMatch({ name }: { name: string }) {
  const [data, setData] = useState<MatchesResponse | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    request<MatchesResponse>('GET', '/api/matches').then(setData, (error: Error) =>
      setProblem(error.message),
    );
  }, []);
  if (!data) return <MessagePage title={problem || 'Loading'} />;
  const { live, upcoming, finished } = matchesToScore(data.matches);
  const none = live.length + upcoming.length + finished.length === 0;
  return (
    <MessagePage title="Which match are you watching?">
      {data.sample && <SampleNotice />}
      <p>You are scoring as {name}.</p>
      {none && <p>There are no matches left to score.</p>}
      <MatchLinks title="Being played" matches={live} />
      <MatchLinks title="Not started" matches={upcoming} />
      <MatchLinks title="Finished" matches={finished}>
        Something wrong? You can correct these until an admin confirms the result.
      </MatchLinks>
    </MessagePage>
  );
}

function MatchLinks({
  title,
  matches,
  children,
}: {
  title: string;
  matches: MatchView[];
  children?: string;
}) {
  if (matches.length === 0) return null;
  return (
    <section className="choose">
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      <ul className="match-list">
        {matches.map((match) => {
          const decided = match.status === 'finished' || match.status === 'super-over';
          const scores = match.innings.map((innings) => `${innings.team} ${scoreText(innings)}`);
          return (
            <li key={match.id}>
              <a href={`/score/${match.id}`} className={scores.length > 0 ? 'stacked' : undefined}>
                <strong>{match.teams.join(' v ')}</strong>
                {scores.length > 0 && <span className="quiet">{scores.join(', ')}</span>}
                {decided && <span className="quiet">{situationText(match)}</span>}
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
