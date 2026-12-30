import './score.css';
import { useCallback, useEffect, useState } from 'react';
import type { MatchesResponse } from '../../shared/api';
import type { MatchView } from '../../shared/match';
import { scoreText } from '../../shared/text';
import type { SourceView } from '../../shared/updates';
import { Field, Form } from '../form';
import { MessagePage } from '../Page';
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
        Watch a match and tap the runs as they happen. No account needed. Say who you are, and an
        admin will let you in.
      </p>
      <Form
        submit="Ask to score"
        onSubmit={async () => {
          const { token } = await request<{ token: string }>('POST', '/api/scorers', { name });
          onAsked(token);
        }}
      >
        <Field label="Your name" hint="Use the name the league knows you by.">
          {(field) => (
            <input
              id={field}
              required
              maxLength={40}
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
    return <MessagePage title="This link does not work">{askAgain}</MessagePage>;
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
        <p>An admin has to let you in. Leave this page open, or come back to it later.</p>
      </MessagePage>
    );
  }
  return <ChooseMatch name={source.name} />;
}

function ChooseMatch({ name }: { name: string }) {
  const [matches, setMatches] = useState<MatchView[] | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    request<MatchesResponse>('GET', '/api/matches').then(
      (answer) => setMatches(answer.matches.filter((match) => match.status !== 'finished')),
      (error: Error) => setProblem(error.message),
    );
  }, []);
  if (!matches) return <MessagePage title={problem || 'Loading'} />;
  const playing = (match: MatchView) => match.status !== 'upcoming';
  const sorted = [...matches.filter(playing), ...matches.filter((match) => !playing(match))];
  return (
    <MessagePage title="Which match are you watching?">
      <p>You are scoring as {name}.</p>
      {sorted.length === 0 && <p>There are no matches left to score.</p>}
      <ul className="match-list choose">
        {sorted.map((match) => (
          <li key={match.id}>
            <a href={`/score/${match.id}`}>
              <strong>{match.teams.join(' v ')}</strong>
              <span className="quiet">
                {match.innings.map((innings) => scoreText(innings)).join(', ') || 'Not started'}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </MessagePage>
  );
}
