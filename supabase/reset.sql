-- 이전 버전의 SQL을 이미 실행한 프로젝트에서, 전부 지우고 schema.sql 을 다시 올릴 때만 쓴다.
-- 주의: 모임, 멤버, 점수 등 모든 데이터가 지워진다.
drop table if exists public.song_quiz_buzzes, public.song_quiz_items, public.song_quiz, public.quiz_answers, public.quiz_questions, public.quiz_games, public.photo_quiz_items, public.photo_quiz, public.liar_votes, public.liar_games, public.team_scores, public.team_members, public.teams, public.poll_votes, public.polls, public.buzzes, public.buzzer_rounds, public.score_entries,
  public.mafia_actions, public.mafia_players, public.mafia_games, public.draws, public.gifts,
  public.member_results, public.pair_results, public.survey_responses, public.events, public.members, public.groups cascade;
do $$
declare r record;
begin
  for r in select oid::regprocedure as sig from pg_proc
           where pronamespace = 'public'::regnamespace
             and (proname like 'mafia\_%' or proname like '\_%' or proname like 'poll\_%' or proname like 'buzz%' or proname like 'gift\_%' or proname like 'team%' or proname like 'liar\_%' or proname like 'pq\_%' or proname like 'qz\_%' or proname like 'sq\_%'
               or proname in ('create_group', 'join_group', 'get_state', 'new_event', 'end_event', 'reopen_event', 'set_event_flag', 'set_gift', 'set_gift_photo', 'get_gift_photo', 'add_draw',
                 'add_scores', 'undo_scores', 'seed_members', 'member_edit', 'member_remove', 'host_transfer', 'tv_join', 'submit_survey', 'get_my_survey', 'export_survey', 'save_results',
                 'clear_results', 'get_results', 'set_reveal'))
  loop execute 'drop function ' || r.sig || ' cascade'; end loop;
end $$;
