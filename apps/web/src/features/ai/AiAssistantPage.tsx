import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertCircle, Bot, Send } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { extractErrorMessage } from '@/lib/utils';
import { aiApi, projectsApi } from '@/services/endpoints';
import { useAuthStore } from '@/stores/auth.store';
import type { AssistantChatResponse } from '@/types/api';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  meta?: AssistantChatResponse;
}

const QUICK_PROMPTS = [
  'Summarize this project',
  'Show overdue tasks',
  'What tasks are currently blocked?',
  'What is the project completion percentage?',
  'What should the team focus on next?',
];

export function AiAssistantPage() {
  const orgId = useAuthStore((s) => s.activeOrganizationId);
  const activeProjectId = useAuthStore((s) => s.activeProjectId);

  const [selectedProjectId, setSelectedProjectId] = useState(activeProjectId ?? '');
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [errorMsg, setErrorMsg] = useState('');

  const statusQuery = useQuery({
    queryKey: ['ai-status', orgId],
    queryFn: () => aiApi.status(orgId!),
    enabled: !!orgId,
  });

  const projectsQuery = useQuery({
    queryKey: ['projects', orgId],
    queryFn: () => projectsApi.list(orgId!, { pageSize: 50 }),
    enabled: !!orgId,
  });

  useEffect(() => {
    const items = projectsQuery.data?.items;
    if (!selectedProjectId && items && items.length > 0) {
      setSelectedProjectId(activeProjectId && items.some((p) => p.id === activeProjectId) ? activeProjectId : items[0].id);
    }
  }, [projectsQuery.data, activeProjectId, selectedProjectId]);

  const chatMutation = useMutation({
    mutationFn: (q: string) => aiApi.chat(orgId!, { projectId: selectedProjectId, question: q }),
    onSuccess: (res) => {
      setMessages((prev) => [...prev, { role: 'assistant', text: res.answer, meta: res }]);
      setErrorMsg('');
    },
    onError: (err) => setErrorMsg(extractErrorMessage(err)),
  });

  const sendQuestion = (q: string) => {
    if (!q.trim() || !selectedProjectId) return;
    setErrorMsg('');
    setMessages((prev) => [...prev, { role: 'user', text: q.trim() }]);
    setQuestion('');
    chatMutation.mutate(q.trim());
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">AI Project Assistant</h1>
          <p className="text-sm text-slate-500">
            Ask grounded questions about your project using live authorized database queries.
          </p>
        </div>

        <Select
          value={selectedProjectId}
          onChange={(e) => {
            setSelectedProjectId(e.target.value);
            setMessages([]);
          }}
          className="w-64"
        >
          <option value="">Select a project...</option>
          {(projectsQuery.data?.items ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </div>

      {statusQuery.data && !statusQuery.data.configured && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <div className="font-semibold">Deterministic Query Mode Active</div>
            <p className="mt-0.5">{statusQuery.data.message}</p>
          </div>
        </div>
      )}

      {/* Quick Prompt Chips */}
      <div className="flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((p) => (
          <Button
            key={p}
            variant="outline"
            size="sm"
            disabled={!selectedProjectId || chatMutation.isPending}
            onClick={() => sendQuestion(p)}
          >
            {p}
          </Button>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-blue-600" />
            Project Intelligence Console
          </CardTitle>
          <CardDescription>
            Responses are strictly derived from live project and task database records.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="min-h-[300px] max-h-[460px] space-y-3 overflow-y-auto rounded-md border border-slate-200 bg-slate-50 p-4">
            {messages.length === 0 ? (
              <div className="py-16 text-center text-xs text-slate-500">
                Select a project above and ask a question or click one of the quick prompts.
              </div>
            ) : (
              messages.map((m, idx) => (
                <div
                  key={idx}
                  className={
                    m.role === 'user'
                      ? 'ml-auto max-w-[80%] rounded-lg bg-slate-900 px-3.5 py-2.5 text-sm text-white'
                      : 'mr-auto max-w-[90%] rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800'
                  }
                >
                  {m.meta && (
                    <div className="mb-1.5 flex items-center gap-2">
                      <Badge variant={m.meta.mode === 'deterministic' ? 'emerald' : 'blue'}>
                        {m.meta.mode === 'deterministic' ? 'Database Query' : 'LLM Grounded'}
                      </Badge>
                      <span className="text-[11px] text-slate-400">
                        {m.meta.stats.completionPercentage}% complete · {m.meta.stats.totalTasks}{' '}
                        tasks
                      </span>
                    </div>
                  )}
                  <div className="whitespace-pre-wrap">{m.text}</div>

                  {m.meta?.referencedTasks && m.meta.referencedTasks.length > 0 && (
                    <div className="mt-3 space-y-1 border-t border-slate-100 pt-2">
                      {m.meta.referencedTasks.map((t) => (
                        <Link
                          key={t.id}
                          to={`/projects/${m.meta!.projectId}/tasks/${t.id}`}
                          className="block text-xs font-medium text-blue-600 hover:underline"
                        >
                          Open task: {t.title}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {errorMsg && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion(question);
            }}
          >
            <Input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about overdue tasks, blockers, completion %, or member workload..."
              disabled={!selectedProjectId || chatMutation.isPending}
            />
            <Button
              type="submit"
              variant="primary"
              disabled={!selectedProjectId || !question.trim() || chatMutation.isPending}
            >
              <Send className="h-4 w-4" />
              Ask
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
