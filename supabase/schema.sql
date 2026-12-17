-- 동불(동인천불알모임) 파티 앱: 테이블과 서버 함수
-- Supabase 대시보드의 SQL Editor에 통째로 붙여 넣고 실행하면 된다.
-- 모든 테이블은 직접 읽기/쓰기를 막고(RLS, 정책 없음), 아래 함수로만 접근한다.
-- 그래서 개발자 도구로 남의 마피아 역할, 공개 전 선물, 마감 전 투표를 볼 수 없다.
--
-- 구조: groups(크루, 한 번 만들면 계속 씀) → events(모임 회차: 송년회, 신년회 …)
-- 선물, 뽑기, 점수, 버저, 투표는 회차마다 따로 쌓인다. 멤버와 마피아는 크루에 붙는다.

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name text not null,
  host_member_id uuid,
  current_event_id uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null,
  name text not null,
  pin text not null,
  created_at timestamptz not null default now()
);
create index if not exists members_user_idx on public.members(user_id);
-- removed_at: 방장이 내보낸 멤버(기록은 남는다). tv: TV 화면용 관전 접속(멤버 목록에 안 나온다).
alter table public.members add column if not exists removed_at timestamptz;
alter table public.members add column if not exists tv boolean not null default false;
alter table public.members drop constraint if exists members_group_id_name_key;
create unique index if not exists members_name_active on public.members(group_id, name) where removed_at is null and not tv;

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  name text not null,
  gifts_revealed boolean not null default false,
  scores_open boolean not null default false,   -- 켜면 방장이 아니어도 점수를 줄 수 있다
  created_at timestamptz not null default now()
);

create table if not exists public.gifts (
  id bigserial primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  title text not null,
  hint text,
  photo text,
  opened_at timestamptz,            -- 방장이 상자를 연 시각. 값이 있으면 모두에게 공개된 선물
  updated_at timestamptz not null default now()
);

create table if not exists public.draws (
  id bigserial primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  kind text not null,
  title text not null,
  result jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.score_entries (
  id bigserial primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  points int not null,
  reason text,
  batch uuid not null,              -- 한 번에 준 점수 묶음(되돌리기 단위)
  created_by uuid not null references public.members(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists score_entries_event_idx on public.score_entries(event_id);

create table if not exists public.buzzer_rounds (
  id bigserial primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  status text not null default 'open',   -- open | closed
  created_at timestamptz not null default now()
);

create table if not exists public.buzzes (
  round_id bigint not null references public.buzzer_rounds(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  wrong boolean not null default false,
  at timestamptz not null default clock_timestamp(),
  primary key (round_id, member_id)
);

create table if not exists public.polls (
  id bigserial primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  question text not null,
  kind text not null,               -- member(멤버 지목) | options(선택지)
  options jsonb,
  anonymous boolean not null default true,
  status text not null default 'open',   -- open | closed
  created_by uuid not null references public.members(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.poll_votes (
  poll_id bigint not null references public.polls(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  choice text not null,
  primary key (poll_id, member_id)
);

create table if not exists public.mafia_games (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  status text not null,            -- night | day | vote | ended
  round int not null default 1,
  phase_ends_at timestamptz,
  discuss_seconds int not null default 180,
  winner text,                     -- mafia | citizen | aborted
  events jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.mafia_players (
  game_id uuid not null references public.mafia_games(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  role text not null,              -- mafia | doctor | police | citizen
  alive boolean not null default true,
  primary key (game_id, member_id)
);

create table if not exists public.mafia_actions (
  game_id uuid not null references public.mafia_games(id) on delete cascade,
  round int not null,
  phase text not null,             -- night | vote
  actor uuid not null references public.members(id) on delete cascade,
  target uuid,
  result jsonb,
  primary key (game_id, round, phase, actor)
);

-- 정답자 기록(정답 연출용). 이전 버전에서 올라온 테이블에도 추가되도록 따로 둔다.
alter table public.buzzer_rounds add column if not exists winner uuid references public.members(id) on delete set null;
alter table public.buzzer_rounds add column if not exists win_points int;
-- 모임 끝내기: 끝난 시각. 값이 있으면 방장 말고는 아무것도 바꿀 수 없다.
alter table public.events add column if not exists ended_at timestamptz;
-- 선물 사진(선택). 폰에서 줄인 JPEG를 data URL 그대로 넣는다. 목록에는 싣지 않고 열 때만 따로 읽는다.
alter table public.gifts add column if not exists photo text;

-- 예전 구조(한 사람당 선물 하나)로 만들어진 DB를 새 구조로 바꾼다
alter table public.gifts add column if not exists opened_at timestamptz;
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'gifts' and column_name = 'id') then
    alter table public.gifts drop constraint gifts_pkey;
    alter table public.gifts add column id bigserial primary key;
  end if;
end $$;
drop function if exists public.set_gift(uuid, text, text);
drop function if exists public.set_gift_photo(uuid, text);
drop function if exists public.get_gift_photo(uuid, uuid);

create table if not exists public.teams (
  id bigserial primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.team_members (
  team_id bigint not null references public.teams(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  primary key (event_id, member_id)
);
create table if not exists public.team_scores (
  id bigserial primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  team_id bigint not null references public.teams(id) on delete cascade,
  points int not null,
  reason text,
  created_by uuid not null references public.members(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.liar_games (
  id bigserial primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  status text not null default 'playing',      -- playing | voting | ended
  category text not null,
  word text not null,
  player_ids uuid[] not null,
  liar_ids uuid[] not null,
  first_id uuid,
  created_at timestamptz not null default now()
);
create table if not exists public.liar_votes (
  game_id bigint not null references public.liar_games(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  target uuid not null,
  primary key (game_id, member_id)
);

-- 사진 퀴즈: 끝내면 줄째 지워서 사진이 남지 않는다
create table if not exists public.photo_quiz (
  id bigserial primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  mc_member_id uuid not null references public.members(id) on delete cascade,
  status text not null default 'setup',        -- setup | playing
  current int not null default 0,              -- 지금 보여 주는 사진 번호(0이면 아직 없음)
  answer_shown boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.photo_quiz_items (
  id bigserial primary key,
  quiz_id bigint not null references public.photo_quiz(id) on delete cascade,
  ord int not null default 0,
  photo text not null,
  answer text
);

-- 동시 퀴즈: 모두 동시에 답을 내고 사회자가 한 번에 공개한다. 끝내면 줄째 지운다.
create table if not exists public.quiz_games (
  id bigserial primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  mc_member_id uuid not null references public.members(id) on delete cascade,
  status text not null default 'setup',        -- setup | playing
  current int not null default 0,
  revealed boolean not null default false,
  scored boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.quiz_questions (
  id bigserial primary key,
  quiz_id bigint not null references public.quiz_games(id) on delete cascade,
  ord int not null default 0,
  text text not null,
  choices jsonb,                               -- 객관식이면 보기 배열, 주관식이면 null
  answer text,
  points int not null default 1
);
create table if not exists public.quiz_answers (
  question_id bigint not null references public.quiz_questions(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  answer text not null,
  correct boolean,
  primary key (question_id, member_id)
);
-- 노래 퀴즈: 사회자가 유튜브 영상과 재생 구간을 넣어 두고, 사회자 폰에서만 그 구간을 튼다.
create table if not exists public.song_quiz (
  id bigserial primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  mc_member_id uuid not null references public.members(id) on delete cascade,
  status text not null default 'setup' check (status in ('setup', 'playing')),
  current int not null default 0,
  answer_shown boolean not null default false,
  plays int not null default 0,                 -- 지금 곡을 몇 번 틀었는지
  played_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.song_quiz_items (
  id bigserial primary key,
  quiz_id bigint not null references public.song_quiz(id) on delete cascade,
  video_id text not null,
  start_sec int not null default 0,
  dur_sec int not null default 5,
  answer text,
  ord int not null default 0
);
create table if not exists public.song_quiz_buzzes (
  quiz_id bigint not null references public.song_quiz(id) on delete cascade,
  ord int not null,
  member_id uuid not null references public.members(id) on delete cascade,
  at timestamptz not null default clock_timestamp(),
  wrong boolean not null default false,
  primary key (quiz_id, ord, member_id)
);
alter table public.song_quiz enable row level security;
alter table public.song_quiz_items enable row level security;
alter table public.song_quiz_buzzes enable row level security;

alter table public.quiz_games enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_answers enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_scores enable row level security;
alter table public.liar_games enable row level security;
alter table public.liar_votes enable row level security;
alter table public.photo_quiz enable row level security;
alter table public.photo_quiz_items enable row level security;
alter table public.groups enable row level security;
alter table public.members enable row level security;
alter table public.events enable row level security;
alter table public.gifts enable row level security;
alter table public.draws enable row level security;
alter table public.score_entries enable row level security;
alter table public.buzzer_rounds enable row level security;
alter table public.buzzes enable row level security;
alter table public.polls enable row level security;
alter table public.poll_votes enable row level security;
alter table public.mafia_games enable row level security;
alter table public.mafia_players enable row level security;
alter table public.mafia_actions enable row level security;

-- ───────────────────────── 공통 ─────────────────────────

create or replace function public._me(p_group uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  select id into v from members where group_id = p_group and user_id = auth.uid() and removed_at is null;
  if v is null then raise exception '이 모임의 멤버가 아니에요'; end if;
  return v;
end $$;

create or replace function public._is_host(p_group uuid, p_member uuid) returns boolean
language sql security definer set search_path = public as $$
  select exists(select 1 from groups where id = p_group and host_member_id = p_member)
$$;

-- 게임에 넣거나 점수를 줄 수 있는 멤버인지(내보낸 멤버와 TV 화면은 제외)
create or replace function public._active(p_group uuid, p_member uuid) returns boolean
language sql security definer set search_path = public as $$
  select exists(select 1 from members where id = p_member and group_id = p_group and removed_at is null and not tv)
$$;

create or replace function public._event(p_group uuid) returns uuid
language sql security definer set search_path = public as $$
  select current_event_id from groups where id = p_group
$$;

-- 크루를 만들면서 첫 모임 회차도 같이 연다
create or replace function public.create_group(p_name text, p_event text, p_host_name text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_code text; v_group uuid; v_member uuid; v_event uuid;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  if length(trim(coalesce(p_event, ''))) = 0 or length(trim(coalesce(p_host_name, ''))) = 0 then
    raise exception '모임 이름과 내 이름을 입력해 주세요';
  end if;
  if p_pin !~ '^[0-9]{4}$' then raise exception '비밀번호는 숫자 4자리예요'; end if;
  loop
    v_code := lpad((floor(random() * 100000))::int::text, 5, '0');
    exit when not exists(select 1 from groups where code = v_code);
  end loop;
  insert into groups(code, name) values (v_code, coalesce(nullif(trim(p_name), ''), '동불')) returning id into v_group;
  insert into members(group_id, user_id, name, pin) values (v_group, auth.uid(), trim(p_host_name), p_pin) returning id into v_member;
  insert into events(group_id, name) values (v_group, trim(p_event)) returning id into v_event;
  update groups set host_member_id = v_member, current_event_id = v_event where id = v_group;
  return jsonb_build_object('group_id', v_group, 'code', v_code, 'member_id', v_member);
end $$;

-- 같은 이름이 이미 있으면 비밀번호가 맞을 때 그 멤버로 다시 들어간다(기기나 브라우저를 바꿨을 때).
create or replace function public.join_group(p_code text, p_name text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_group uuid; m members%rowtype; v_member uuid;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  if length(trim(p_name)) = 0 then raise exception '이름을 입력해 주세요'; end if;
  if p_pin !~ '^[0-9]{4}$' then raise exception '비밀번호는 숫자 4자리예요'; end if;
  select id into v_group from groups where code = trim(p_code);
  if v_group is null then raise exception '입장 코드가 맞지 않아요'; end if;

  select * into m from members where group_id = v_group and name = trim(p_name) and removed_at is null and not tv;
  if found then
    if m.pin <> p_pin then raise exception '이미 있는 이름이에요. 본인이면 처음 정한 비밀번호를 입력해 주세요'; end if;
    if exists(select 1 from members where group_id = v_group and user_id = auth.uid() and id <> m.id and removed_at is null and not tv) then
      raise exception '이 기기는 이미 다른 이름으로 들어와 있어요';
    end if;
    delete from members where group_id = v_group and user_id = auth.uid() and tv;   -- TV로 쓰던 기기면 관전 자리를 비운다
    update members set user_id = auth.uid() where id = m.id;
    return jsonb_build_object('group_id', v_group, 'member_id', m.id);
  end if;

  select id into v_member from members where group_id = v_group and user_id = auth.uid() and removed_at is null and not tv;
  if v_member is not null then
    return jsonb_build_object('group_id', v_group, 'member_id', v_member);
  end if;
  if (select count(*) from members where group_id = v_group and removed_at is null and not tv) >= 30 then raise exception '모임 정원이 찼어요'; end if;
  delete from members where group_id = v_group and user_id = auth.uid() and tv;
  -- 내보내진 기기가 새 이름으로 다시 들어오면 예전 자리와 기기 연결을 끊는다
  update members set user_id = gen_random_uuid() where group_id = v_group and user_id = auth.uid() and removed_at is not null;
  insert into members(group_id, user_id, name, pin) values (v_group, auth.uid(), trim(p_name), p_pin) returning id into v_member;
  return jsonb_build_object('group_id', v_group, 'member_id', v_member);
end $$;

-- 방장: 멤버를 이름만으로 미리 넣어 둔다(테스트용 또는 친구 자리 미리 만들기).
-- 미리 넣은 멤버는 아직 기기가 없는 빈자리다. 친구가 같은 이름과 이 비밀번호로 입장하면 그 자리를 이어받는다.
create or replace function public.seed_members(p_group uuid, p_names text[], p_pin text) returns int
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); v_name text; n int := 0;
begin
  if not _is_host(p_group, v_me) then raise exception '방장만 할 수 있어요'; end if;
  if p_pin !~ '^[0-9]{4}$' then raise exception '비밀번호는 숫자 4자리예요'; end if;
  foreach v_name in array coalesce(p_names, '{}') loop
    v_name := left(trim(v_name), 10);
    continue when length(v_name) = 0;
    continue when exists(select 1 from members where group_id = p_group and name = v_name and removed_at is null and not tv);
    if (select count(*) from members where group_id = p_group and removed_at is null and not tv) >= 30 then raise exception '모임 정원이 찼어요'; end if;
    -- 적은 순서대로 보이도록 시각을 한 명씩 다르게 남긴다
    insert into members(group_id, user_id, name, pin, created_at) values (p_group, gen_random_uuid(), v_name, p_pin, clock_timestamp() + n * interval '1 millisecond');
    n := n + 1;
  end loop;
  return n;
end $$;

-- 방장: 멤버 이름이나 비밀번호를 바꾼다(null이면 그대로). 자기 이름과 비밀번호는 누구나 바꿀 수 있다.
create or replace function public.member_edit(p_group uuid, p_member uuid, p_name text, p_pin text) returns void
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); v_name text := left(trim(coalesce(p_name, '')), 10);
begin
  if p_member <> v_me and not _is_host(p_group, v_me) then raise exception '방장만 할 수 있어요'; end if;
  if not _active(p_group, p_member) then raise exception '멤버를 찾을 수 없어요'; end if;
  if p_name is not null then
    if length(v_name) = 0 then raise exception '이름을 입력해 주세요'; end if;
    if exists(select 1 from members where group_id = p_group and name = v_name and id <> p_member and removed_at is null and not tv) then
      raise exception '이미 있는 이름이에요';
    end if;
    update members set name = v_name where id = p_member;
  end if;
  if p_pin is not null then
    if p_pin !~ '^[0-9]{4}$' then raise exception '비밀번호는 숫자 4자리예요'; end if;
    update members set pin = p_pin where id = p_member;
  end if;
end $$;

-- 방장: 멤버를 내보낸다. 지난 점수와 기록에는 이름이 남고, 그 기기는 더 이상 이 모임을 쓸 수 없다.
create or replace function public.member_remove(p_group uuid, p_member uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group);
begin
  if not _is_host(p_group, v_me) then raise exception '방장만 할 수 있어요'; end if;
  if p_member = v_me then raise exception '방장은 내보낼 수 없어요. 먼저 방장을 넘겨 주세요'; end if;
  if not _active(p_group, p_member) then raise exception '멤버를 찾을 수 없어요'; end if;
  delete from team_members tm using teams t where tm.team_id = t.id and t.event_id = _event(p_group) and tm.member_id = p_member;
  delete from gifts where member_id = p_member and event_id = _event(p_group) and opened_at is null;
  update members set removed_at = now() where id = p_member;
end $$;

-- 방장: 방장을 다른 멤버에게 넘긴다
create or replace function public.host_transfer(p_group uuid, p_member uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group);
begin
  if not _is_host(p_group, v_me) then raise exception '방장만 할 수 있어요'; end if;
  if not _active(p_group, p_member) then raise exception '멤버를 찾을 수 없어요'; end if;
  update groups set host_member_id = p_member where id = p_group;
end $$;

-- TV 화면: 입장 코드만으로 관전용으로 들어온다. 이미 멤버인 기기는 그 멤버 그대로 본다.
create or replace function public.tv_join(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_group uuid; v_member uuid;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  select id into v_group from groups where code = trim(p_code);
  if v_group is null then raise exception '입장 코드가 맞지 않아요'; end if;
  select id into v_member from members where group_id = v_group and user_id = auth.uid() and removed_at is null;
  if v_member is null then
    -- 관전 자리는 5개까지. 넘으면 가장 오래된 자리를 넘겨받는다.
    if (select count(*) from members where group_id = v_group and tv) >= 5 then
      select id into v_member from members where group_id = v_group and tv order by created_at limit 1;
      update members set user_id = auth.uid(), created_at = now() where id = v_member;
    else
      insert into members(group_id, user_id, name, pin, tv) values (v_group, auth.uid(), 'TV', '0000', true) returning id into v_member;
    end if;
  end if;
  return jsonb_build_object('group_id', v_group, 'member_id', v_member);
end $$;

-- 방장: 다음 모임 회차를 연다. 지난 회차의 점수와 선물은 기록으로 남는다.
create or replace function public.new_event(p_group uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); v_event uuid;
begin
  if not _is_host(p_group, v_me) then raise exception '방장만 할 수 있어요'; end if;
  if length(trim(coalesce(p_name, ''))) = 0 then raise exception '모임 이름을 입력해 주세요'; end if;
  insert into events(group_id, name) values (p_group, trim(p_name)) returning id into v_event;
  update groups set current_event_id = v_event where id = p_group;
  return v_event;
end $$;

-- 방장: 모임을 끝낸다. 열려 있던 버저와 투표를 닫고, 진행 중인 마피아를 중단한다.
create or replace function public.end_event(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); v_event uuid := _event(p_group);
begin
  if not _is_host(p_group, v_me) then raise exception '방장만 할 수 있어요'; end if;
  update buzzer_rounds set status = 'closed' where event_id = v_event and status = 'open';
  update polls set status = 'closed' where event_id = v_event and status = 'open';
  update mafia_games set status = 'ended', winner = coalesce(winner, 'aborted'), phase_ends_at = null
    where group_id = p_group and status <> 'ended';
  update events set ended_at = now() where id = v_event and ended_at is null;
end $$;

-- 방장: 실수로 끝냈을 때 다시 연다
create or replace function public.reopen_event(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group);
begin
  if not _is_host(p_group, v_me) then raise exception '방장만 할 수 있어요'; end if;
  update events set ended_at = null where id = _event(p_group);
end $$;

-- 끝난 모임의 기록은 방장만 바꿀 수 있다. 함수마다 검사하지 않고 테이블에서 한 번에 막는다.
create or replace function public._block_after_end() returns trigger
language plpgsql security definer set search_path = public as $$
declare j jsonb; v_event uuid; v_group uuid; v_ended timestamptz;
begin
  if tg_op = 'DELETE' then j := to_jsonb(old) - 'photo'; else j := to_jsonb(new) - 'photo'; end if;
  if auth.uid() is null then                      -- 앱이 아닌 관리 작업(SQL 편집기, 연쇄 삭제)은 막지 않는다
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  v_event := (j->>'event_id')::uuid;
  if v_event is null and j ? 'round_id' then select event_id into v_event from buzzer_rounds where id = (j->>'round_id')::bigint;
  elsif v_event is null and j ? 'poll_id' then select event_id into v_event from polls where id = (j->>'poll_id')::bigint;
  elsif v_event is null and j ? 'game_id' then
    select g.current_event_id into v_event from mafia_games mg join groups g on g.id = mg.group_id where mg.id = (j->>'game_id')::uuid;
  end if;
  select ended_at, group_id into v_ended, v_group from events where id = v_event;
  if v_ended is not null and not exists(
      select 1 from groups g join members m on m.id = g.host_member_id where g.id = v_group and m.user_id = auth.uid()) then
    raise exception '끝난 모임이에요. 방장만 바꿀 수 있어요';
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end $$;

do $$
declare t text;
begin
  foreach t in array array['gifts', 'draws', 'score_entries', 'team_scores', 'buzzes', 'polls', 'poll_votes', 'mafia_actions'] loop
    execute format('drop trigger if exists block_after_end on public.%I', t);
    execute format('create trigger block_after_end before insert or update or delete on public.%I for each row execute function public._block_after_end()', t);
  end loop;
end $$;

create or replace function public.set_event_flag(p_group uuid, p_what text, p_value boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group);
begin
  if not _is_host(p_group, v_me) then raise exception '방장만 할 수 있어요'; end if;
  if p_what = 'gifts' then update events set gifts_revealed = p_value where id = _event(p_group);
  elsif p_what = 'scores_open' then update events set scores_open = p_value where id = _event(p_group);
  else raise exception '알 수 없는 항목이에요'; end if;
end $$;

create or replace function public.get_state(p_group uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); g groups%rowtype; e events%rowtype; r jsonb;
begin
  select * into g from groups where id = p_group;
  select * into e from events where id = g.current_event_id;
  select jsonb_build_object(
    'group', jsonb_build_object('id', g.id, 'name', g.name, 'code', g.code, 'host_member_id', g.host_member_id),
    'event', jsonb_build_object('id', e.id, 'name', e.name, 'gifts_revealed', e.gifts_revealed, 'scores_open', e.scores_open, 'ended_at', e.ended_at),
    'me', (select jsonb_build_object('id', id, 'name', name, 'is_host', id = g.host_member_id, 'tv', tv) from members where id = v_me),
    'members', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', m.name,
        'has_gift', exists(select 1 from gifts x where x.member_id = m.id and x.event_id = e.id)
      ) order by m.created_at, m.id), '[]'::jsonb) from members m where m.group_id = p_group and m.removed_at is null and not m.tv),
    -- 내보낸 멤버: 지난 기록에 이름을 보여 주는 데만 쓴다
    'former', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name)), '[]'::jsonb)
               from members m where m.group_id = p_group and m.removed_at is not null),
    -- 열리기 전 선물은 힌트만 보인다. 누가 뭘 가져왔는지는 본인만 안다.
    'gifts', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', x.id, 'opened', x.opened_at is not null, 'opened_at', x.opened_at, 'mine', x.member_id = v_me, 'hint', x.hint,
        'member_id', case when x.opened_at is not null or x.member_id = v_me then x.member_id end,
        'title', case when x.opened_at is not null or x.member_id = v_me then x.title end,
        'has_photo', x.photo is not null and (x.opened_at is not null or x.member_id = v_me)
      ) order by md5(x.id::text)), '[]'::jsonb) from gifts x where x.event_id = e.id),
    'teams', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name,
        'member_ids', (select coalesce(jsonb_agg(tm.member_id), '[]'::jsonb) from team_members tm where tm.team_id = t.id),
        'total', (select coalesce(sum(points), 0)::int from team_scores ts where ts.team_id = t.id)
      ) order by t.id), '[]'::jsonb) from teams t where t.event_id = e.id),
    'team_log', (select coalesce(jsonb_agg(l order by (l->>'id')::bigint desc), '[]'::jsonb) from (
        select jsonb_build_object('id', id, 'team_id', team_id, 'points', points, 'reason', reason, 'by', created_by) l
        from team_scores where event_id = e.id order by id desc limit 6) q),
    'liar_on', exists(select 1 from liar_games where group_id = p_group and status <> 'ended'),
    'photo_on', exists(select 1 from photo_quiz where group_id = p_group),
    'quiz_on', exists(select 1 from quiz_games where group_id = p_group),
    'song_on', exists(select 1 from song_quiz where group_id = p_group),
    'draws', (select coalesce(jsonb_agg(d order by (d->>'id')::bigint desc), '[]'::jsonb) from (
        select jsonb_build_object('id', id, 'member_id', member_id, 'kind', kind, 'title', title,
          'result', result, 'created_at', created_at) d
        from draws where event_id = e.id order by id desc limit 30) q),
    'scores', (select coalesce(jsonb_agg(jsonb_build_object('member_id', member_id, 'total', total)), '[]'::jsonb)
               from (select member_id, sum(points)::int total from score_entries where event_id = e.id group by member_id) q),
    'score_log', (select coalesce(jsonb_agg(l order by (l->>'at') desc), '[]'::jsonb) from (
        select jsonb_build_object('batch', batch, 'points', max(points), 'reason', max(reason), 'by', max(created_by::text),
          'at', max(created_at), 'member_ids', jsonb_agg(member_id)) l
        from score_entries where event_id = e.id group by batch order by max(created_at) desc limit 8) q),
    'past', (select coalesce(jsonb_agg(p order by (p->>'created_at') desc), '[]'::jsonb) from (
        select jsonb_build_object('id', ev.id, 'name', ev.name, 'created_at', ev.created_at,
          'scores', (select coalesce(jsonb_agg(jsonb_build_object('member_id', member_id, 'total', total) order by total desc), '[]'::jsonb)
                     from (select member_id, sum(points)::int total from score_entries where event_id = ev.id group by member_id) t)) p
        from events ev where ev.group_id = p_group and ev.id <> e.id order by ev.created_at desc limit 12) q),
    'mafia', (select jsonb_build_object('id', id, 'status', status) from mafia_games
              where group_id = p_group order by created_at desc limit 1),
    'buzzer_open', exists(select 1 from buzzer_rounds where event_id = e.id and status = 'open'),
    'poll_open', exists(select 1 from polls where event_id = e.id and status = 'open')
  ) into r;
  return r;
end $$;

-- ───────────────────────── 선물, 뽑기 ─────────────────────────

-- 선물 등록. 한 사람이 여러 개 넣을 수 있다. 사진(data URL)은 선택.
create or replace function public.gift_add(p_group uuid, p_title text, p_hint text, p_photo text) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); v_event uuid := _event(p_group); v_id bigint;
begin
  if length(trim(coalesce(p_title, ''))) = 0 then raise exception '선물 이름을 적어 주세요'; end if;
  if p_photo is not null then
    if p_photo !~ '^data:image/(jpeg|png|webp);base64,' then raise exception '사진 형식이 올바르지 않아요'; end if;
    if length(p_photo) > 700000 then raise exception '사진이 너무 커요'; end if;
  end if;
  if (select count(*) from gifts where event_id = v_event and member_id = v_me) >= 10 then raise exception '선물은 한 사람당 10개까지예요'; end if;
  insert into gifts(event_id, member_id, title, hint, photo)
  values (v_event, v_me, left(trim(p_title), 40), nullif(left(trim(coalesce(p_hint, '')), 60), ''), p_photo) returning id into v_id;
  return v_id;
end $$;

-- 내 선물은 열리기 전까지 지울 수 있다. 방장은 언제든 지울 수 있다.
create or replace function public.gift_delete(p_gift bigint) returns void
language plpgsql security definer set search_path = public as $$
declare x gifts%rowtype; v_group uuid; v_me uuid;
begin
  select * into x from gifts where id = p_gift;
  if not found then raise exception '선물을 찾을 수 없어요'; end if;
  select group_id into v_group from events where id = x.event_id;
  v_me := _me(v_group);
  if not _is_host(v_group, v_me) and (x.member_id <> v_me or x.opened_at is not null) then
    raise exception '열리기 전의 내 선물만 지울 수 있어요';
  end if;
  delete from gifts where id = p_gift;
end $$;

-- 방장: 상자 하나를 연다. 그 순간 모두에게 공개된다.
create or replace function public.gift_open(p_gift bigint) returns void
language plpgsql security definer set search_path = public as $$
declare x gifts%rowtype; v_group uuid; v_me uuid;
begin
  select * into x from gifts where id = p_gift;
  if not found then raise exception '선물을 찾을 수 없어요'; end if;
  select group_id into v_group from events where id = x.event_id;
  v_me := _me(v_group);
  if not _is_host(v_group, v_me) then raise exception '선물 상자는 방장이 열어요'; end if;
  update gifts set opened_at = now() where id = p_gift and opened_at is null;
end $$;

-- 사진은 내 선물이거나, 이미 열린 선물일 때만 읽을 수 있다
create or replace function public.gift_photo(p_gift bigint) returns text
language plpgsql security definer set search_path = public as $$
declare x gifts%rowtype; v_group uuid; v_me uuid;
begin
  select * into x from gifts where id = p_gift;
  if not found then return null; end if;
  select group_id into v_group from events where id = x.event_id;
  v_me := _me(v_group);
  if x.member_id <> v_me and x.opened_at is null then raise exception '아직 열리지 않은 선물이에요'; end if;
  return x.photo;
end $$;

create or replace function public.add_draw(p_group uuid, p_kind text, p_title text, p_result jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group);
begin
  insert into draws(event_id, member_id, kind, title, result)
  values (_event(p_group), v_me, p_kind, left(coalesce(nullif(trim(p_title), ''), '뽑기'), 60), p_result);
end $$;

-- ───────────────────────── 점수판 ─────────────────────────

-- 여러 명에게 한 번에 같은 점수를 준다(팀 승리 등). 음수면 감점.
create or replace function public.add_scores(p_group uuid, p_members uuid[], p_points int, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); v_event uuid := _event(p_group); v_batch uuid := gen_random_uuid(); n int;
begin
  if not _is_host(p_group, v_me) and not (select scores_open from events where id = v_event) then
    raise exception '지금은 방장만 점수를 줄 수 있어요';
  end if;
  if p_points is null or p_points = 0 or abs(p_points) > 1000 then raise exception '점수는 0이 아닌 값으로, 1000 이하여야 해요'; end if;
  insert into score_entries(event_id, member_id, points, reason, batch, created_by)
  select v_event, m.id, p_points, nullif(left(trim(coalesce(p_reason, '')), 40), ''), v_batch, v_me
  from members m where m.group_id = p_group and m.id = any(p_members) and m.removed_at is null and not m.tv;
  get diagnostics n = row_count;
  if n = 0 then raise exception '점수를 받을 사람을 골라 주세요'; end if;
  return v_batch;
end $$;

-- 점수 묶음 하나를 되돌린다. 방장이거나, 본인이 준 점수일 때.
create or replace function public.undo_scores(p_group uuid, p_batch uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group);
begin
  delete from score_entries
  where batch = p_batch and event_id = _event(p_group)
    and (_is_host(p_group, v_me) or created_by = v_me);
  if not found then raise exception '되돌릴 수 없는 점수예요'; end if;
end $$;

-- ───────────────────────── 퀴즈 버저 ─────────────────────────

-- 방장: 새 문제. 버저를 열고 지난 기록을 닫는다.
create or replace function public.buzzer_open(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); v_event uuid := _event(p_group);
begin
  if not _is_host(p_group, v_me) then raise exception '방장만 버저를 열 수 있어요'; end if;
  update buzzer_rounds set status = 'closed' where event_id = v_event and status = 'open';
  insert into buzzer_rounds(event_id) values (v_event);
end $$;

create or replace function public.buzzer_close(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group);
begin
  if not _is_host(p_group, v_me) then raise exception '방장만 할 수 있어요'; end if;
  update buzzer_rounds set status = 'closed' where event_id = _event(p_group) and status = 'open';
end $$;

-- 누른 순서는 서버 시계로 매긴다
create or replace function public.buzz(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); v_round bigint;
begin
  select id into v_round from buzzer_rounds where event_id = _event(p_group) and status = 'open' order by id desc limit 1;
  if v_round is null then raise exception '버저가 닫혀 있어요'; end if;
  insert into buzzes(round_id, member_id) values (v_round, v_me) on conflict do nothing;
end $$;

-- 방장: 오답 처리. 다음으로 누른 사람에게 기회가 넘어간다.
create or replace function public.buzzer_wrong(p_group uuid, p_member uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group);
begin
  if not _is_host(p_group, v_me) then raise exception '방장만 할 수 있어요'; end if;
  update buzzes set wrong = true
  where member_id = p_member
    and round_id = (select id from buzzer_rounds where event_id = _event(p_group) order by id desc limit 1);
end $$;

-- 방장: 정답 처리. 점수를 주고, 정답자를 남기고, 버저를 닫는다(한 번에).
create or replace function public.buzzer_correct(p_group uuid, p_member uuid, p_points int) returns void
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); v_event uuid := _event(p_group); v_round bigint;
begin
  if not _is_host(p_group, v_me) then raise exception '방장만 할 수 있어요'; end if;
  select id into v_round from buzzer_rounds where event_id = v_event and status = 'open' order by id desc limit 1;
  if v_round is null then raise exception '버저가 닫혀 있어요'; end if;
  if not exists(select 1 from buzzes where round_id = v_round and member_id = p_member) then
    raise exception '버저를 누른 사람만 정답 처리할 수 있어요';
  end if;
  if p_points is null or p_points < 1 or p_points > 100 then raise exception '점수는 1에서 100 사이여야 해요'; end if;
  insert into score_entries(event_id, member_id, points, reason, batch, created_by)
  values (v_event, p_member, p_points, '퀴즈 정답', gen_random_uuid(), v_me);
  update buzzer_rounds set status = 'closed', winner = p_member, win_points = p_points where id = v_round;
end $$;

create or replace function public.buzzer_state(p_group uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); r buzzer_rounds%rowtype;
begin
  select * into r from buzzer_rounds where event_id = _event(p_group) order by id desc limit 1;
  if not found then
    return jsonb_build_object('round', null, 'buzzes', '[]'::jsonb, 'is_host', _is_host(p_group, v_me), 'me_buzzed', false);
  end if;
  return jsonb_build_object(
    'round', jsonb_build_object('id', r.id, 'status', r.status, 'winner', r.winner, 'win_points', r.win_points),
    'is_host', _is_host(p_group, v_me),
    'me_buzzed', exists(select 1 from buzzes where round_id = r.id and member_id = v_me),
    'buzzes', (select coalesce(jsonb_agg(jsonb_build_object('member_id', b.member_id, 'wrong', b.wrong,
        'ms', round(extract(epoch from (b.at - f.first_at)) * 1000)::int) order by b.at), '[]'::jsonb)
      from buzzes b, (select min(at) first_at from buzzes where round_id = r.id) f where b.round_id = r.id));
end $$;

-- ───────────────────────── 현장 투표 ─────────────────────────

-- 누구나 투표를 열 수 있다. 한 번에 하나만 열려 있다.
create or replace function public.poll_create(p_group uuid, p_question text, p_kind text, p_options jsonb, p_anonymous boolean) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); v_event uuid := _event(p_group); v_id bigint; v_opts jsonb;
begin
  if length(trim(coalesce(p_question, ''))) = 0 then raise exception '질문을 입력해 주세요'; end if;
  if p_kind = 'options' then
    select jsonb_agg(distinct trim(x)) into v_opts from jsonb_array_elements_text(coalesce(p_options, '[]'::jsonb)) x where length(trim(x)) > 0;
    if v_opts is null or jsonb_array_length(v_opts) < 2 then raise exception '선택지를 2개 이상 적어 주세요'; end if;
    if jsonb_array_length(v_opts) > 10 then raise exception '선택지는 10개까지예요'; end if;
    -- 입력한 순서를 지킨다
    select jsonb_agg(o order by ord) into v_opts from (
      select trim(x) o, min(ord) ord from jsonb_array_elements_text(p_options) with ordinality t(x, ord)
      where length(trim(x)) > 0 group by trim(x)) q;
  elsif p_kind <> 'member' then raise exception '알 수 없는 투표 종류예요';
  end if;
  update polls set status = 'closed' where event_id = v_event and status = 'open';
  insert into polls(event_id, question, kind, options, anonymous, created_by)
  values (v_event, left(trim(p_question), 80), p_kind, v_opts, coalesce(p_anonymous, true), v_me) returning id into v_id;
  return v_id;
end $$;

create or replace function public.poll_vote(p_poll bigint, p_choice text) returns void
language plpgsql security definer set search_path = public as $$
declare p polls%rowtype; v_group uuid; v_me uuid;
begin
  select * into p from polls where id = p_poll;
  if not found then raise exception '투표를 찾을 수 없어요'; end if;
  select group_id into v_group from events where id = p.event_id;
  v_me := _me(v_group);
  if p.status <> 'open' then raise exception '이미 마감된 투표예요'; end if;
  if p.kind = 'member' then
    if not exists(select 1 from members where group_id = v_group and id::text = p_choice and removed_at is null and not tv) then raise exception '멤버 중에서 골라 주세요'; end if;
  elsif not (p.options ? p_choice) then raise exception '선택지 중에서 골라 주세요';
  end if;
  insert into poll_votes(poll_id, member_id, choice) values (p_poll, v_me, p_choice)
  on conflict (poll_id, member_id) do update set choice = excluded.choice;
end $$;

-- 마감은 투표를 연 사람이나 방장이 한다. 마감해야 결과가 보인다.
create or replace function public.poll_close(p_poll bigint) returns void
language plpgsql security definer set search_path = public as $$
declare p polls%rowtype; v_group uuid; v_me uuid;
begin
  select * into p from polls where id = p_poll;
  if not found then raise exception '투표를 찾을 수 없어요'; end if;
  select group_id into v_group from events where id = p.event_id;
  v_me := _me(v_group);
  if p.created_by <> v_me and not _is_host(v_group, v_me) then raise exception '투표를 연 사람이나 방장만 마감할 수 있어요'; end if;
  update polls set status = 'closed' where id = p_poll;
end $$;

create or replace function public._poll_json(p polls, p_me uuid) returns jsonb
language sql security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'question', p.question, 'kind', p.kind, 'options', p.options, 'anonymous', p.anonymous,
    'status', p.status, 'created_by', p.created_by,
    'voted', (select count(*) from poll_votes where poll_id = p.id),
    'my_choice', (select choice from poll_votes where poll_id = p.id and member_id = p_me),
    'results', case when p.status = 'closed' then
        (select coalesce(jsonb_agg(jsonb_build_object('choice', choice, 'count', c,
            'voters', case when p.anonymous then null else voters end) order by c desc, choice), '[]'::jsonb)
         from (select choice, count(*) c, jsonb_agg(member_id) voters from poll_votes where poll_id = p.id group by choice) t)
      else null end)
$$;

create or replace function public.poll_state(p_group uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); v_event uuid := _event(p_group);
begin
  return jsonb_build_object(
    'is_host', _is_host(p_group, v_me),
    'me', v_me,
    'polls', (select coalesce(jsonb_agg(_poll_json(p, v_me) order by p.id desc), '[]'::jsonb)
              from polls p where p.id in (select id from polls where event_id = v_event order by id desc limit 8)));
end $$;

-- ───────────────────────── 팀 ─────────────────────────

-- 방장: 팀을 새로 짠다. p_teams = [{"name": "1팀", "member_ids": ["...", ...]}, ...]. 기존 팀과 팀 점수는 지워진다.
create or replace function public.teams_set(p_group uuid, p_teams jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); v_event uuid := _event(p_group); t jsonb; v_team bigint; i int := 0;
begin
  if not _is_host(p_group, v_me) then raise exception '방장만 팀을 짤 수 있어요'; end if;
  delete from teams where event_id = v_event;
  for t in select * from jsonb_array_elements(coalesce(p_teams, '[]'::jsonb)) loop
    i := i + 1;
    insert into teams(event_id, name) values (v_event, coalesce(nullif(left(trim(t->>'name'), 12), ''), i || '팀')) returning id into v_team;
    insert into team_members(team_id, event_id, member_id)
    select v_team, v_event, m.id from members m
    where m.group_id = p_group and m.removed_at is null and not m.tv and m.id in (select x::uuid from jsonb_array_elements_text(t->'member_ids') x)
    on conflict (event_id, member_id) do nothing;
  end loop;
end $$;

create or replace function public.team_rename(p_group uuid, p_team bigint, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group);
begin
  if not _is_host(p_group, v_me) then raise exception '방장만 할 수 있어요'; end if;
  if length(trim(coalesce(p_name, ''))) = 0 then raise exception '팀 이름을 적어 주세요'; end if;
  update teams set name = left(trim(p_name), 12) where id = p_team and event_id = _event(p_group);
end $$;

-- 팀 점수. 음수면 감점. 방장이거나 "누구나 점수 주기"가 켜져 있을 때.
create or replace function public.team_add_score(p_group uuid, p_team bigint, p_points int, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); v_event uuid := _event(p_group);
begin
  if not _is_host(p_group, v_me) and not (select scores_open from events where id = v_event) then
    raise exception '지금은 방장만 점수를 줄 수 있어요';
  end if;
  if p_points is null or p_points = 0 or abs(p_points) > 1000 then raise exception '점수는 0이 아닌 값으로, 1000 이하여야 해요'; end if;
  if not exists(select 1 from teams where id = p_team and event_id = v_event) then raise exception '팀을 찾을 수 없어요'; end if;
  insert into team_scores(event_id, team_id, points, reason, created_by)
  values (v_event, p_team, p_points, nullif(left(trim(coalesce(p_reason, '')), 40), ''), v_me);
end $$;

create or replace function public.team_undo_score(p_group uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group);
begin
  delete from team_scores where id = p_id and event_id = _event(p_group) and (_is_host(p_group, v_me) or created_by = v_me);
  if not found then raise exception '되돌릴 수 없는 점수예요'; end if;
end $$;

-- ───────────────────────── 라이어 게임 ─────────────────────────

-- 방장: 제시어와 인원을 정해 시작한다. 라이어는 서버가 무작위로 뽑는다.
create or replace function public.liar_start(p_group uuid, p_members uuid[], p_category text, p_word text, p_liars int) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); ids uuid[]; n int; v_id bigint;
begin
  if not _is_host(p_group, v_me) then raise exception '방장만 시작할 수 있어요'; end if;
  if length(trim(coalesce(p_word, ''))) = 0 then raise exception '제시어가 비어 있어요'; end if;
  select array_agg(id order by random()) into ids from members where group_id = p_group and id = any(p_members) and removed_at is null and not tv;
  n := coalesce(array_length(ids, 1), 0);
  if n < 3 then raise exception '3명 이상이어야 해요'; end if;
  if p_liars < 1 or p_liars * 2 >= n then raise exception '라이어 수가 너무 많거나 적어요'; end if;
  update liar_games set status = 'ended' where group_id = p_group and status <> 'ended';
  insert into liar_games(group_id, category, word, player_ids, liar_ids, first_id)
  values (p_group, left(trim(coalesce(p_category, '')), 20), left(trim(p_word), 30), ids, ids[1:p_liars], ids[1 + floor(random() * n)::int])
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.liar_vote(p_game bigint, p_target uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g liar_games%rowtype; v_me uuid;
begin
  select * into g from liar_games where id = p_game;
  if not found then raise exception '게임을 찾을 수 없어요'; end if;
  v_me := _me(g.group_id);
  if g.status <> 'voting' then raise exception '지금은 투표 시간이 아니에요'; end if;
  if not (v_me = any(g.player_ids)) then raise exception '이번 판에 참가하지 않았어요'; end if;
  if not (p_target = any(g.player_ids)) or p_target = v_me then raise exception '다른 참가자 중에서 골라 주세요'; end if;
  insert into liar_votes(game_id, member_id, target) values (p_game, v_me, p_target)
  on conflict (game_id, member_id) do update set target = excluded.target;
end $$;

-- 방장: 다음 단계로. playing → voting → ended
create or replace function public.liar_advance(p_game bigint) returns void
language plpgsql security definer set search_path = public as $$
declare g liar_games%rowtype; v_me uuid;
begin
  select * into g from liar_games where id = p_game;
  if not found then raise exception '게임을 찾을 수 없어요'; end if;
  v_me := _me(g.group_id);
  if not _is_host(g.group_id, v_me) then raise exception '방장만 할 수 있어요'; end if;
  update liar_games set status = case status when 'playing' then 'voting' else 'ended' end where id = p_game and status <> 'ended';
end $$;

-- 제시어는 라이어가 아닌 참가자에게만, 라이어가 누구인지는 끝난 뒤에만 내려간다
create or replace function public.liar_state(p_group uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); g liar_games%rowtype; v_in boolean; v_liar boolean;
begin
  select * into g from liar_games where group_id = p_group order by id desc limit 1;
  if not found then return jsonb_build_object('game', null, 'is_host', _is_host(p_group, v_me)); end if;
  v_in := v_me = any(g.player_ids); v_liar := v_me = any(g.liar_ids);
  return jsonb_build_object(
    'is_host', _is_host(p_group, v_me),
    'game', jsonb_build_object('id', g.id, 'status', g.status, 'category', g.category, 'player_ids', to_jsonb(g.player_ids),
      'first_id', g.first_id, 'liar_count', array_length(g.liar_ids, 1),
      'voted', (select count(*) from liar_votes where game_id = g.id),
      'word', case when g.status = 'ended' then g.word end,
      'liar_ids', case when g.status = 'ended' then to_jsonb(g.liar_ids) end,
      'tally', case when g.status = 'ended' then
          (select coalesce(jsonb_agg(jsonb_build_object('target', target, 'count', c) order by c desc), '[]'::jsonb)
           from (select target, count(*) c from liar_votes where game_id = g.id group by target) t) end),
    'me', jsonb_build_object('id', v_me, 'in_game', v_in, 'is_liar', v_in and v_liar,
      'word', case when v_in and not v_liar then g.word end,
      'vote', (select target from liar_votes where game_id = g.id and member_id = v_me)));
end $$;

-- ───────────────────────── 사진 퀴즈 ─────────────────────────

create or replace function public._pq_can(q photo_quiz, p_me uuid) returns boolean
language sql security definer set search_path = public as $$
  select q.mc_member_id = p_me or _is_host(q.group_id, p_me)
$$;

-- 방장: 사진 퀴즈를 만들고 사회자를 정한다(자기 자신도 가능). 진행 중이던 퀴즈와 사진은 지워진다.
create or replace function public.pq_create(p_group uuid, p_mc uuid) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); v_id bigint;
begin
  if not _is_host(p_group, v_me) then raise exception '방장만 만들 수 있어요'; end if;
  if not _active(p_group, p_mc) then raise exception '사회자는 멤버 중에서 골라 주세요'; end if;
  delete from photo_quiz where group_id = p_group;
  insert into photo_quiz(group_id, mc_member_id) values (p_group, p_mc) returning id into v_id;
  return v_id;
end $$;

create or replace function public.pq_add(p_quiz bigint, p_photo text, p_answer text) returns bigint
language plpgsql security definer set search_path = public as $$
declare q photo_quiz%rowtype; v_me uuid; v_id bigint;
begin
  select * into q from photo_quiz where id = p_quiz;
  if not found then raise exception '퀴즈를 찾을 수 없어요'; end if;
  v_me := _me(q.group_id);
  if not _pq_can(q, v_me) then raise exception '사회자만 사진을 넣을 수 있어요'; end if;
  if q.status <> 'setup' then raise exception '시작한 뒤에는 사진을 넣을 수 없어요'; end if;
  if p_photo !~ '^data:image/(jpeg|png|webp);base64,' then raise exception '사진 형식이 올바르지 않아요'; end if;
  if length(p_photo) > 700000 then raise exception '사진이 너무 커요'; end if;
  if (select count(*) from photo_quiz_items where quiz_id = p_quiz) >= 60 then raise exception '사진은 60장까지예요'; end if;
  insert into photo_quiz_items(quiz_id, photo, answer, ord)
  values (p_quiz, p_photo, nullif(left(trim(coalesce(p_answer, '')), 30), ''),
    (select coalesce(max(ord), 0) + 1 from photo_quiz_items where quiz_id = p_quiz)) returning id into v_id;
  return v_id;
end $$;

-- 사회자: 사진 한 장의 정답을 고치거나(p_answer), 사진을 뺀다(p_remove = true)
create or replace function public.pq_edit(p_item bigint, p_answer text, p_remove boolean) returns void
language plpgsql security definer set search_path = public as $$
declare q photo_quiz%rowtype; v_me uuid;
begin
  select pq.* into q from photo_quiz pq join photo_quiz_items i on i.quiz_id = pq.id where i.id = p_item;
  if not found then raise exception '사진을 찾을 수 없어요'; end if;
  v_me := _me(q.group_id);
  if not _pq_can(q, v_me) then raise exception '사회자만 할 수 있어요'; end if;
  if coalesce(p_remove, false) then
    if q.status <> 'setup' then raise exception '시작한 뒤에는 뺄 수 없어요'; end if;
    delete from photo_quiz_items where id = p_item;
  else
    update photo_quiz_items set answer = nullif(left(trim(coalesce(p_answer, '')), 30), '') where id = p_item;
  end if;
end $$;

-- 사회자: 진행. p_action = start(순서를 섞고 시작) | next | prev | answer(정답 보이기/숨기기) | end(끝내고 사진 전부 삭제)
create or replace function public.pq_control(p_quiz bigint, p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare q photo_quiz%rowtype; v_me uuid; n int;
begin
  select * into q from photo_quiz where id = p_quiz for update;
  if not found then raise exception '퀴즈를 찾을 수 없어요'; end if;
  v_me := _me(q.group_id);
  if not _pq_can(q, v_me) then raise exception '사회자만 진행할 수 있어요'; end if;
  select count(*) into n from photo_quiz_items where quiz_id = p_quiz;
  if p_action = 'start' then
    if n = 0 then raise exception '사진을 먼저 넣어 주세요'; end if;
    update photo_quiz_items i set ord = r.rn from (select id, row_number() over (order by random()) rn from photo_quiz_items where quiz_id = p_quiz) r where i.id = r.id;
    update photo_quiz set status = 'playing', current = 0, answer_shown = false where id = p_quiz;
  elsif p_action = 'next' then
    update photo_quiz set current = least(current + 1, n), answer_shown = false where id = p_quiz and status = 'playing';
  elsif p_action = 'prev' then
    update photo_quiz set current = greatest(current - 1, 0), answer_shown = false where id = p_quiz and status = 'playing';
  elsif p_action = 'answer' then
    update photo_quiz set answer_shown = not answer_shown where id = p_quiz and status = 'playing';
  elsif p_action = 'end' then
    delete from photo_quiz where id = p_quiz;
  else raise exception '알 수 없는 동작이에요';
  end if;
end $$;

create or replace function public.pq_state(p_group uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); q photo_quiz%rowtype; v_can boolean; cur photo_quiz_items%rowtype;
begin
  select * into q from photo_quiz where group_id = p_group order by id desc limit 1;
  if not found then return jsonb_build_object('quiz', null, 'is_host', _is_host(p_group, v_me)); end if;
  v_can := _pq_can(q, v_me);
  select * into cur from photo_quiz_items where quiz_id = q.id and ord = q.current and q.status = 'playing';
  return jsonb_build_object(
    'is_host', _is_host(p_group, v_me), 'can_control', v_can,
    'quiz', jsonb_build_object('id', q.id, 'status', q.status, 'mc', q.mc_member_id, 'current', q.current, 'answer_shown', q.answer_shown,
      'total', (select count(*) from photo_quiz_items where quiz_id = q.id)),
    'item', case when cur.id is not null then jsonb_build_object('id', cur.id,
      'answer', case when q.answer_shown or v_can then cur.answer end) end,
    'items', case when v_can and q.status = 'setup' then
        (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'answer', answer) order by ord, id), '[]'::jsonb) from photo_quiz_items where quiz_id = q.id) end);
end $$;

-- 사진은 사회자이거나, 이미 화면에 나온 사진일 때만 읽을 수 있다
create or replace function public.pq_photo(p_item bigint) returns text
language plpgsql security definer set search_path = public as $$
declare q photo_quiz%rowtype; i photo_quiz_items%rowtype; v_me uuid;
begin
  select * into i from photo_quiz_items where id = p_item;
  if not found then return null; end if;
  select * into q from photo_quiz where id = i.quiz_id;
  v_me := _me(q.group_id);
  if not _pq_can(q, v_me) and not (q.status = 'playing' and i.ord <= q.current) then raise exception '아직 나오지 않은 사진이에요'; end if;
  return i.photo;
end $$;

-- ───────────────────────── 동시 퀴즈 ─────────────────────────

create or replace function public._qz_can(q quiz_games, p_me uuid) returns boolean
language sql security definer set search_path = public as $$
  select q.mc_member_id = p_me or _is_host(q.group_id, p_me)
$$;

-- 답 비교용: 공백과 대소문자를 무시한다
create or replace function public._qz_norm(t text) returns text
language sql immutable as $$ select lower(regexp_replace(coalesce(t, ''), '\s+', '', 'g')) $$;

create or replace function public.qz_create(p_group uuid, p_mc uuid) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); v_id bigint;
begin
  if not _is_host(p_group, v_me) then raise exception '방장만 만들 수 있어요'; end if;
  if not _active(p_group, p_mc) then raise exception '사회자는 멤버 중에서 골라 주세요'; end if;
  delete from quiz_games where group_id = p_group;
  insert into quiz_games(group_id, mc_member_id) values (p_group, p_mc) returning id into v_id;
  return v_id;
end $$;

-- 사회자: 문제를 한 개 또는 여러 개 넣는다. p_items = [{"text": "...", "choices": ["가","나"] 또는 null, "answer": "...", "points": 1}, ...]
create or replace function public.qz_add(p_quiz bigint, p_items jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare q quiz_games%rowtype; v_me uuid; x jsonb; n int := 0; v_ord int; v_choices jsonb;
begin
  select * into q from quiz_games where id = p_quiz;
  if not found then raise exception '퀴즈를 찾을 수 없어요'; end if;
  v_me := _me(q.group_id);
  if not _qz_can(q, v_me) then raise exception '사회자만 문제를 넣을 수 있어요'; end if;
  select coalesce(max(ord), 0) into v_ord from quiz_questions where quiz_id = p_quiz;
  for x in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    continue when length(trim(coalesce(x->>'text', ''))) = 0;
    if v_ord >= 100 then raise exception '문제는 100개까지예요'; end if;
    v_choices := case when jsonb_typeof(x->'choices') = 'array' and jsonb_array_length(x->'choices') >= 2 then x->'choices' end;
    v_ord := v_ord + 1; n := n + 1;
    insert into quiz_questions(quiz_id, ord, text, choices, answer, points)
    values (p_quiz, v_ord, left(trim(x->>'text'), 200), v_choices, nullif(left(trim(coalesce(x->>'answer', '')), 60), ''),
      greatest(1, least(coalesce((x->>'points')::int, 1), 100)));
  end loop;
  return n;
end $$;

create or replace function public.qz_remove(p_question bigint) returns void
language plpgsql security definer set search_path = public as $$
declare q quiz_games%rowtype; v_me uuid;
begin
  select g.* into q from quiz_games g join quiz_questions x on x.quiz_id = g.id where x.id = p_question;
  if not found then raise exception '문제를 찾을 수 없어요'; end if;
  v_me := _me(q.group_id);
  if not _qz_can(q, v_me) then raise exception '사회자만 할 수 있어요'; end if;
  if q.status <> 'setup' then raise exception '시작한 뒤에는 뺄 수 없어요'; end if;
  delete from quiz_questions where id = p_question;
end $$;

-- 참가자: 지금 문제에 답을 낸다. 공개 전까지 바꿀 수 있다. 사회자는 답을 알기 때문에 낼 수 없다.
create or replace function public.qz_answer(p_quiz bigint, p_answer text) returns void
language plpgsql security definer set search_path = public as $$
declare q quiz_games%rowtype; v_me uuid; v_q bigint;
begin
  select * into q from quiz_games where id = p_quiz;
  if not found then raise exception '퀴즈를 찾을 수 없어요'; end if;
  v_me := _me(q.group_id);
  if q.mc_member_id = v_me then raise exception '사회자는 답을 낼 수 없어요'; end if;
  if q.status <> 'playing' or q.current < 1 then raise exception '아직 문제가 나오지 않았어요'; end if;
  if q.revealed then raise exception '이미 정답이 공개됐어요'; end if;
  if length(trim(coalesce(p_answer, ''))) = 0 then raise exception '답을 적어 주세요'; end if;
  select id into v_q from quiz_questions where quiz_id = p_quiz and ord = q.current;
  insert into quiz_answers(question_id, member_id, answer) values (v_q, v_me, left(trim(p_answer), 60))
  on conflict (question_id, member_id) do update set answer = excluded.answer;
end $$;

-- 사회자: 진행. start(순서 그대로 시작) | next | reveal(모두의 답과 정답 공개, 자동 채점) | score(맞힌 사람에게 점수) | end(끝내고 삭제)
create or replace function public.qz_control(p_quiz bigint, p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare q quiz_games%rowtype; v_me uuid; n int; cur quiz_questions%rowtype; v_event uuid; v_batch uuid := gen_random_uuid();
begin
  select * into q from quiz_games where id = p_quiz for update;
  if not found then raise exception '퀴즈를 찾을 수 없어요'; end if;
  v_me := _me(q.group_id);
  if not _qz_can(q, v_me) then raise exception '사회자만 진행할 수 있어요'; end if;
  select count(*) into n from quiz_questions where quiz_id = p_quiz;
  select * into cur from quiz_questions where quiz_id = p_quiz and ord = q.current;
  if p_action = 'start' then
    -- 문제를 안 넣고 시작하면 말로 내는 문제(빈 문제)로 진행한다
    if n = 0 then insert into quiz_questions(quiz_id, ord, text) values (p_quiz, 1, ''); end if;
    update quiz_questions x set ord = r.rn from (select id, row_number() over (order by ord, id) rn from quiz_questions where quiz_id = p_quiz) r where x.id = r.id;
    update quiz_games set status = 'playing', current = 1, revealed = false, scored = false where id = p_quiz;
  elsif p_action = 'next' then
    if q.status <> 'playing' then raise exception '퀴즈가 진행 중이 아니에요'; end if;
    -- 넣어 둔 문제가 끝나면 말로 내는 문제를 이어서 만든다
    if q.current >= n then
      if n >= 200 then raise exception '문제는 200개까지예요'; end if;
      insert into quiz_questions(quiz_id, ord, text) values (p_quiz, n + 1, '');
    end if;
    update quiz_games set current = current + 1, revealed = false, scored = false where id = p_quiz;
  elsif p_action = 'reveal' then
    if q.status <> 'playing' or cur.id is null then raise exception '공개할 문제가 없어요'; end if;
    if cur.answer is not null then
      update quiz_answers set correct = (_qz_norm(answer) = _qz_norm(cur.answer)) where question_id = cur.id and correct is null;
    end if;
    update quiz_games set revealed = true where id = p_quiz;
  elsif p_action = 'score' then
    if not q.revealed then raise exception '정답을 먼저 공개해 주세요'; end if;
    if q.scored then raise exception '이 문제는 이미 점수를 줬어요'; end if;
    v_event := _event(q.group_id);
    insert into score_entries(event_id, member_id, points, reason, batch, created_by)
    select v_event, a.member_id, cur.points, '퀴즈 ' || q.current || '번', v_batch, v_me from quiz_answers a where a.question_id = cur.id and a.correct;
    update quiz_games set scored = true where id = p_quiz;
  elsif p_action = 'end' then
    delete from quiz_games where id = p_quiz;
  else raise exception '알 수 없는 동작이에요';
  end if;
end $$;

-- 사회자: 공개 전에 지금 문제의 정답을 적어 둔다(말로 낸 문제도 자동 채점되게). 비우면 지운다.
create or replace function public.qz_set_answer(p_quiz bigint, p_answer text) returns void
language plpgsql security definer set search_path = public as $$
declare q quiz_games%rowtype; v_me uuid;
begin
  select * into q from quiz_games where id = p_quiz;
  if not found then raise exception '퀴즈를 찾을 수 없어요'; end if;
  v_me := _me(q.group_id);
  if not _qz_can(q, v_me) then raise exception '사회자만 할 수 있어요'; end if;
  if q.status <> 'playing' or q.revealed then raise exception '공개하기 전에만 적을 수 있어요'; end if;
  update quiz_questions set answer = nullif(left(trim(coalesce(p_answer, '')), 60), '') where quiz_id = p_quiz and ord = q.current;
end $$;

-- 사회자: 공개한 뒤 한 사람의 정답 여부를 손으로 고친다(주관식 채점)
create or replace function public.qz_mark(p_quiz bigint, p_member uuid, p_correct boolean) returns void
language plpgsql security definer set search_path = public as $$
declare q quiz_games%rowtype; v_me uuid;
begin
  select * into q from quiz_games where id = p_quiz;
  if not found then raise exception '퀴즈를 찾을 수 없어요'; end if;
  v_me := _me(q.group_id);
  if not _qz_can(q, v_me) then raise exception '사회자만 채점할 수 있어요'; end if;
  if not q.revealed then raise exception '정답을 먼저 공개해 주세요'; end if;
  if q.scored then raise exception '점수를 준 뒤에는 바꿀 수 없어요'; end if;
  update quiz_answers set correct = p_correct
  where member_id = p_member and question_id = (select id from quiz_questions where quiz_id = p_quiz and ord = q.current);
end $$;

-- 공개 전에는 누가 냈는지만, 공개 후에는 모두의 답이 내려간다
create or replace function public.qz_state(p_group uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); q quiz_games%rowtype; v_can boolean; cur quiz_questions%rowtype;
begin
  select * into q from quiz_games where group_id = p_group order by id desc limit 1;
  if not found then return jsonb_build_object('quiz', null, 'is_host', _is_host(p_group, v_me)); end if;
  v_can := _qz_can(q, v_me);
  select * into cur from quiz_questions where quiz_id = q.id and ord = q.current and q.status = 'playing';
  return jsonb_build_object(
    'is_host', _is_host(p_group, v_me), 'can_control', v_can, 'is_mc', q.mc_member_id = v_me,
    'quiz', jsonb_build_object('id', q.id, 'status', q.status, 'mc', q.mc_member_id, 'current', q.current, 'revealed', q.revealed, 'scored', q.scored,
      'total', (select count(*) from quiz_questions where quiz_id = q.id)),
    'question', case when cur.id is not null then jsonb_build_object('id', cur.id, 'text', cur.text, 'choices', cur.choices, 'points', cur.points,
      'answer', case when q.revealed or q.mc_member_id = v_me then cur.answer end) end,
    'answers', case when cur.id is not null then
        (select coalesce(jsonb_agg(jsonb_build_object('member_id', a.member_id,
            'answer', case when q.revealed then a.answer end, 'correct', case when q.revealed then a.correct end)), '[]'::jsonb)
         from quiz_answers a where a.question_id = cur.id) else '[]'::jsonb end,
    'my_answer', (select answer from quiz_answers where question_id = cur.id and member_id = v_me),
    'items', case when v_can and q.status = 'setup' then
        (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'text', text, 'choices', choices, 'answer', answer, 'points', points) order by ord, id), '[]'::jsonb)
         from quiz_questions where quiz_id = q.id) end);
end $$;

-- ───────────────────────── 노래 퀴즈 ─────────────────────────

-- 영상 제목이 보이면 답을 알게 되니, 곡을 넣고 트는 것은 사회자만 한다. 방장은 끝내기만 할 수 있다.
create or replace function public._sq_can(q song_quiz, p_me uuid) returns boolean
language sql security definer set search_path = public as $$
  select q.mc_member_id = p_me
$$;

-- 방장: 노래 퀴즈를 만들고 사회자를 정한다. 진행 중이던 노래 퀴즈는 지워진다.
create or replace function public.sq_create(p_group uuid, p_mc uuid) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); v_id bigint;
begin
  if not _is_host(p_group, v_me) then raise exception '방장만 만들 수 있어요'; end if;
  if not _active(p_group, p_mc) then raise exception '사회자는 멤버 중에서 골라 주세요'; end if;
  delete from song_quiz where group_id = p_group;
  insert into song_quiz(group_id, mc_member_id) values (p_group, p_mc) returning id into v_id;
  return v_id;
end $$;

-- 사회자: 곡을 넣는다. p_video = 유튜브 영상 ID(11자), p_start = 시작 초, p_dur = 재생 길이(초)
create or replace function public.sq_add(p_quiz bigint, p_video text, p_start int, p_dur int, p_answer text) returns bigint
language plpgsql security definer set search_path = public as $$
declare q song_quiz%rowtype; v_me uuid; v_id bigint;
begin
  select * into q from song_quiz where id = p_quiz;
  if not found then raise exception '퀴즈를 찾을 수 없어요'; end if;
  v_me := _me(q.group_id);
  if not _sq_can(q, v_me) then raise exception '사회자만 곡을 넣을 수 있어요'; end if;
  if q.status <> 'setup' then raise exception '시작한 뒤에는 곡을 넣을 수 없어요'; end if;
  if p_video is null or p_video !~ '^[A-Za-z0-9_-]{11}$' then raise exception '유튜브 주소를 알아볼 수 없어요'; end if;
  if (select count(*) from song_quiz_items where quiz_id = p_quiz) >= 50 then raise exception '곡은 50개까지예요'; end if;
  insert into song_quiz_items(quiz_id, video_id, start_sec, dur_sec, answer, ord)
  values (p_quiz, p_video, greatest(0, least(coalesce(p_start, 0), 36000)), greatest(1, least(coalesce(p_dur, 5), 60)),
    nullif(left(trim(coalesce(p_answer, '')), 40), ''),
    (select coalesce(max(ord), 0) + 1 from song_quiz_items where quiz_id = p_quiz)) returning id into v_id;
  return v_id;
end $$;

create or replace function public.sq_remove(p_item bigint) returns void
language plpgsql security definer set search_path = public as $$
declare q song_quiz%rowtype; v_me uuid;
begin
  select sq.* into q from song_quiz sq join song_quiz_items i on i.quiz_id = sq.id where i.id = p_item;
  if not found then raise exception '곡을 찾을 수 없어요'; end if;
  v_me := _me(q.group_id);
  if not _sq_can(q, v_me) then raise exception '사회자만 할 수 있어요'; end if;
  if q.status <> 'setup' then raise exception '시작한 뒤에는 뺄 수 없어요'; end if;
  delete from song_quiz_items where id = p_item;
  update song_quiz_items i set ord = r.rn from (select id, row_number() over (order by ord, id) rn from song_quiz_items where quiz_id = q.id) r where i.id = r.id;
end $$;

-- 사회자: 진행. start | next | prev | play(틀었다고 알림) | answer(정답 보이기/숨기기) | clear(버저 다시 받기) | end(끝내고 삭제)
create or replace function public.sq_control(p_quiz bigint, p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare q song_quiz%rowtype; v_me uuid; n int;
begin
  select * into q from song_quiz where id = p_quiz for update;
  if not found then raise exception '퀴즈를 찾을 수 없어요'; end if;
  v_me := _me(q.group_id);
  if not (_sq_can(q, v_me) or (p_action = 'end' and _is_host(q.group_id, v_me))) then raise exception '사회자만 진행할 수 있어요'; end if;
  select count(*) into n from song_quiz_items where quiz_id = p_quiz;
  if p_action = 'start' then
    if n = 0 then raise exception '곡을 먼저 넣어 주세요'; end if;
    delete from song_quiz_buzzes where quiz_id = p_quiz;
    update song_quiz set status = 'playing', current = 1, answer_shown = false, plays = 0, played_at = null where id = p_quiz;
  elsif p_action = 'next' then
    update song_quiz set current = least(current + 1, n), answer_shown = false, plays = 0, played_at = null where id = p_quiz and status = 'playing' and current < n;
  elsif p_action = 'prev' then
    update song_quiz set current = greatest(current - 1, 1), answer_shown = false, plays = 0, played_at = null where id = p_quiz and status = 'playing' and current > 1;
  elsif p_action = 'play' then
    update song_quiz set plays = plays + 1, played_at = now() where id = p_quiz and status = 'playing';
  elsif p_action = 'answer' then
    update song_quiz set answer_shown = not answer_shown where id = p_quiz and status = 'playing';
  elsif p_action = 'clear' then
    delete from song_quiz_buzzes where quiz_id = p_quiz and ord = q.current;
  elsif p_action = 'end' then
    delete from song_quiz where id = p_quiz;
  else raise exception '알 수 없는 동작이에요';
  end if;
end $$;

-- 누른 순서는 서버 시계로 매긴다. 사회자는 누를 수 없다.
create or replace function public.sq_buzz(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); q song_quiz%rowtype;
begin
  select * into q from song_quiz where group_id = p_group and status = 'playing' order by id desc limit 1;
  if not found then raise exception '노래 퀴즈가 진행 중이 아니에요'; end if;
  if q.mc_member_id = v_me then raise exception '사회자는 누를 수 없어요'; end if;
  if not _active(p_group, v_me) then raise exception '멤버만 누를 수 있어요'; end if;
  if q.answer_shown then raise exception '이미 정답이 공개됐어요'; end if;
  insert into song_quiz_buzzes(quiz_id, ord, member_id) values (q.id, q.current, v_me) on conflict do nothing;
end $$;

-- 사회자: 오답 처리. 다음으로 누른 사람에게 기회가 넘어간다.
create or replace function public.sq_wrong(p_quiz bigint, p_member uuid) returns void
language plpgsql security definer set search_path = public as $$
declare q song_quiz%rowtype; v_me uuid;
begin
  select * into q from song_quiz where id = p_quiz;
  if not found then raise exception '퀴즈를 찾을 수 없어요'; end if;
  v_me := _me(q.group_id);
  if not _sq_can(q, v_me) then raise exception '사회자만 할 수 있어요'; end if;
  update song_quiz_buzzes set wrong = true where quiz_id = p_quiz and ord = q.current and member_id = p_member;
end $$;

-- 영상 주소와 재생 구간은 사회자에게만 간다(다른 사람이 미리 찾아볼 수 없게).
create or replace function public.sq_state(p_group uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); q song_quiz%rowtype; v_can boolean; cur song_quiz_items%rowtype;
begin
  select * into q from song_quiz where group_id = p_group order by id desc limit 1;
  if not found then return jsonb_build_object('quiz', null, 'is_host', _is_host(p_group, v_me)); end if;
  v_can := _sq_can(q, v_me);
  select * into cur from song_quiz_items where quiz_id = q.id and ord = q.current and q.status = 'playing';
  return jsonb_build_object(
    'is_host', _is_host(p_group, v_me), 'can_control', v_can, 'is_mc', q.mc_member_id = v_me,
    'quiz', jsonb_build_object('id', q.id, 'status', q.status, 'mc', q.mc_member_id, 'current', q.current, 'answer_shown', q.answer_shown,
      'plays', q.plays, 'total', (select count(*) from song_quiz_items where quiz_id = q.id)),
    'item', case when cur.id is not null then jsonb_build_object('id', cur.id,
      'answer', case when q.answer_shown or v_can then cur.answer end,
      'video_id', case when v_can then cur.video_id end,
      'start_sec', case when v_can then cur.start_sec end,
      'dur_sec', case when v_can then cur.dur_sec end) end,
    'me_buzzed', exists(select 1 from song_quiz_buzzes where quiz_id = q.id and ord = q.current and member_id = v_me),
    'buzzes', (select coalesce(jsonb_agg(jsonb_build_object('member_id', b.member_id, 'wrong', b.wrong,
        'ms', round(extract(epoch from (b.at - f.first_at)) * 1000)::int) order by b.at), '[]'::jsonb)
      from song_quiz_buzzes b, (select min(at) first_at from song_quiz_buzzes where quiz_id = q.id and ord = q.current) f
      where b.quiz_id = q.id and b.ord = q.current),
    'items', case when v_can and q.status = 'setup' then
        (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'video_id', video_id, 'start_sec', start_sec, 'dur_sec', dur_sec, 'answer', answer) order by ord, id), '[]'::jsonb)
         from song_quiz_items where quiz_id = q.id) end);
end $$;

-- ───────────────────────── 마피아 ─────────────────────────

create or replace function public.mafia_start(
  p_group uuid, p_members uuid[], p_mafia int, p_doctor boolean, p_police boolean, p_discuss int
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); v_game uuid; n int; ids uuid[]; i int; v_role text;
begin
  if not _is_host(p_group, v_me) then raise exception '방장만 시작할 수 있어요'; end if;
  select array_agg(id order by random()) into ids from members where group_id = p_group and id = any(p_members) and removed_at is null and not tv;
  n := coalesce(array_length(ids, 1), 0);
  if n < 4 then raise exception '4명 이상이어야 해요'; end if;
  if p_mafia < 1 or p_mafia * 2 >= n then raise exception '마피아 수가 너무 많거나 적어요'; end if;
  if p_mafia + (case when p_doctor then 1 else 0 end) + (case when p_police then 1 else 0 end) > n then
    raise exception '직업 수가 인원보다 많아요';
  end if;

  update mafia_games set status = 'ended', winner = coalesce(winner, 'aborted')
  where group_id = p_group and status <> 'ended';

  insert into mafia_games(group_id, status, round, discuss_seconds)
  values (p_group, 'night', 1, greatest(30, least(coalesce(p_discuss, 180), 900))) returning id into v_game;

  for i in 1..n loop
    if i <= p_mafia then v_role := 'mafia';
    elsif p_doctor and i = p_mafia + 1 then v_role := 'doctor';
    elsif p_police and i = p_mafia + (case when p_doctor then 1 else 0 end) + 1 then v_role := 'police';
    else v_role := 'citizen';
    end if;
    insert into mafia_players(game_id, member_id, role) values (v_game, ids[i], v_role);
  end loop;
  return v_game;
end $$;

create or replace function public._mafia_winner(p_game uuid) returns text
language plpgsql security definer set search_path = public as $$
declare m int; c int;
begin
  select count(*) filter (where role = 'mafia'), count(*) filter (where role <> 'mafia')
    into m, c from mafia_players where game_id = p_game and alive;
  if m = 0 then return 'citizen'; end if;
  if m >= c then return 'mafia'; end if;
  return null;
end $$;

-- 현재 단계(밤 또는 투표)를 지금까지 제출된 선택으로 마감한다
create or replace function public._mafia_resolve(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g mafia_games%rowtype; v_target uuid; v_saved uuid; v_killed uuid; v_win text;
  v_top int; v_top_n int; v_abstain int; v_tally jsonb; v_event jsonb; v_was_mafia boolean;
begin
  select * into g from mafia_games where id = p_game for update;

  if g.status = 'night' then
    select a.target into v_target
    from mafia_actions a join mafia_players p on p.game_id = a.game_id and p.member_id = a.actor
    where a.game_id = p_game and a.round = g.round and a.phase = 'night'
      and p.role = 'mafia' and p.alive and a.target is not null
    group by a.target order by count(*) desc, random() limit 1;

    select a.target into v_saved
    from mafia_actions a join mafia_players p on p.game_id = a.game_id and p.member_id = a.actor
    where a.game_id = p_game and a.round = g.round and a.phase = 'night' and p.role = 'doctor' and p.alive
    limit 1;

    if v_target is not null and (v_saved is null or v_saved <> v_target) then
      v_killed := v_target;
      update mafia_players set alive = false where game_id = p_game and member_id = v_killed;
    end if;
    v_event := jsonb_build_object('type', 'night', 'round', g.round, 'killed', v_killed,
      'saved', (v_target is not null and v_killed is null));
    v_win := _mafia_winner(p_game);
    if v_win is not null then
      update mafia_games set status = 'ended', winner = v_win, phase_ends_at = null,
        events = events || v_event where id = p_game;
    else
      update mafia_games set status = 'day', phase_ends_at = now() + make_interval(secs => g.discuss_seconds),
        events = events || v_event where id = p_game;
    end if;

  elsif g.status = 'vote' then
    select coalesce(jsonb_agg(jsonb_build_object('target', t.target, 'count', t.c) order by t.c desc), '[]'::jsonb)
      into v_tally
    from (select a.target, count(*) c from mafia_actions a
          where a.game_id = p_game and a.round = g.round and a.phase = 'vote' and a.target is not null
          group by a.target) t;
    select count(*) into v_abstain from mafia_actions
      where game_id = p_game and round = g.round and phase = 'vote' and target is null;
    v_top := coalesce((v_tally->0->>'count')::int, 0);
    select count(*) into v_top_n from jsonb_array_elements(v_tally) x where (x->>'count')::int = v_top;

    v_killed := null;
    -- 최다 득표가 한 명이고 기권보다 많을 때만 처형한다
    if v_top > 0 and v_top_n = 1 and v_top > v_abstain then
      v_killed := (v_tally->0->>'target')::uuid;
      select role = 'mafia' into v_was_mafia from mafia_players where game_id = p_game and member_id = v_killed;
      update mafia_players set alive = false where game_id = p_game and member_id = v_killed;
    end if;
    v_event := jsonb_build_object('type', 'vote', 'round', g.round, 'executed', v_killed,
      'was_mafia', v_was_mafia, 'tally', v_tally, 'abstain', v_abstain);
    v_win := _mafia_winner(p_game);
    if v_win is not null then
      update mafia_games set status = 'ended', winner = v_win, phase_ends_at = null,
        events = events || v_event where id = p_game;
    else
      update mafia_games set status = 'night', round = g.round + 1, phase_ends_at = null,
        events = events || v_event where id = p_game;
    end if;
  end if;
end $$;

-- 밤: 역할에 따라 의미가 달라진다(마피아=제거, 의사=보호, 경찰=조사, 시민=효과 없는 지목).
-- 투표: p_target 이 null 이면 기권.
create or replace function public.mafia_act(p_game uuid, p_target uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g mafia_games%rowtype; v_me uuid; me mafia_players%rowtype; t mafia_players%rowtype;
  v_result jsonb; v_alive int; v_acted int;
begin
  select * into g from mafia_games where id = p_game for update;
  if not found then raise exception '게임을 찾을 수 없어요'; end if;
  v_me := _me(g.group_id);
  select * into me from mafia_players where game_id = p_game and member_id = v_me;
  if not found then raise exception '이번 판에 참가하지 않았어요'; end if;
  if not me.alive then raise exception '탈락한 뒤에는 선택할 수 없어요'; end if;
  if g.status not in ('night', 'vote') then raise exception '지금은 선택하는 시간이 아니에요'; end if;

  if p_target is not null then
    select * into t from mafia_players where game_id = p_game and member_id = p_target;
    if not found or not t.alive then raise exception '살아 있는 참가자만 고를 수 있어요'; end if;
  end if;

  if g.status = 'night' then
    if p_target is null then raise exception '한 명을 골라 주세요'; end if;
    if me.role = 'mafia' and t.role = 'mafia' then raise exception '같은 편은 고를 수 없어요'; end if;
    if me.role <> 'doctor' and p_target = v_me then raise exception '자기 자신은 고를 수 없어요'; end if;
    if me.role = 'police' then
      if exists(select 1 from mafia_actions where game_id = p_game and round = g.round and phase = 'night' and actor = v_me) then
        raise exception '이번 밤에는 이미 조사했어요';
      end if;
      v_result := jsonb_build_object('is_mafia', t.role = 'mafia');
    end if;
  end if;

  insert into mafia_actions(game_id, round, phase, actor, target, result)
  values (p_game, g.round, g.status, v_me, p_target, v_result)
  on conflict (game_id, round, phase, actor) do update set target = excluded.target, result = excluded.result;

  select count(*) into v_alive from mafia_players where game_id = p_game and alive;
  select count(*) into v_acted from mafia_actions a join mafia_players p
    on p.game_id = a.game_id and p.member_id = a.actor
    where a.game_id = p_game and a.round = g.round and a.phase = g.status and p.alive;
  if v_acted >= v_alive then perform _mafia_resolve(p_game); end if;

  return coalesce(v_result, '{}'::jsonb);
end $$;

-- 토론을 끝내고 투표를 연다. 방장은 언제든, 다른 사람은 토론 시간이 끝난 뒤에만.
create or replace function public.mafia_start_vote(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g mafia_games%rowtype; v_me uuid;
begin
  select * into g from mafia_games where id = p_game for update;
  if not found then raise exception '게임을 찾을 수 없어요'; end if;
  v_me := _me(g.group_id);
  if g.status <> 'day' then return; end if;
  if not _is_host(g.group_id, v_me) and now() < g.phase_ends_at then
    raise exception '토론 시간이 아직 남았어요';
  end if;
  update mafia_games set status = 'vote', phase_ends_at = null where id = p_game;
end $$;

-- 방장: 누가 폰을 내려놔서 멈췄을 때, 지금까지 제출된 것만으로 넘긴다
create or replace function public.mafia_force(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g mafia_games%rowtype; v_me uuid;
begin
  select * into g from mafia_games where id = p_game;
  if not found then raise exception '게임을 찾을 수 없어요'; end if;
  v_me := _me(g.group_id);
  if not _is_host(g.group_id, v_me) then raise exception '방장만 할 수 있어요'; end if;
  if g.status in ('night', 'vote') then perform _mafia_resolve(p_game); end if;
end $$;

create or replace function public.mafia_abort(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g mafia_games%rowtype; v_me uuid;
begin
  select * into g from mafia_games where id = p_game;
  if not found then raise exception '게임을 찾을 수 없어요'; end if;
  v_me := _me(g.group_id);
  if not _is_host(g.group_id, v_me) then raise exception '방장만 할 수 있어요'; end if;
  update mafia_games set status = 'ended', winner = 'aborted', phase_ends_at = null
  where id = p_game and status <> 'ended';
end $$;

-- 호출한 사람이 볼 수 있는 것만 담아서 돌려준다
create or replace function public.mafia_state(p_group uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_me uuid := _me(p_group); g mafia_games%rowtype; me mafia_players%rowtype; v_in boolean;
begin
  select * into g from mafia_games where group_id = p_group order by created_at desc limit 1;
  if not found then
    return jsonb_build_object('game', null, 'is_host', _is_host(p_group, v_me), 'now', now());
  end if;
  select * into me from mafia_players where game_id = g.id and member_id = v_me;
  v_in := found;

  return jsonb_build_object(
    'now', now(),
    'is_host', _is_host(p_group, v_me),
    'game', jsonb_build_object('id', g.id, 'status', g.status, 'round', g.round,
      'phase_ends_at', g.phase_ends_at, 'discuss_seconds', g.discuss_seconds,
      'winner', g.winner, 'events', g.events),
    'players', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.member_id, 'name', m.name, 'alive', p.alive,
        'acted', exists(select 1 from mafia_actions a where a.game_id = g.id and a.round = g.round
                        and a.phase = g.status and a.actor = p.member_id),
        'role', case when g.status = 'ended' or p.member_id = v_me
                       or (v_in and me.role = 'mafia' and p.role = 'mafia')
                     then p.role else null end
      ) order by m.created_at, m.id), '[]'::jsonb)
      from mafia_players p join members m on m.id = p.member_id where p.game_id = g.id),
    'me', jsonb_build_object(
      'id', v_me, 'in_game', v_in,
      'role', case when v_in then me.role else null end,
      'alive', case when v_in then me.alive else false end,
      'action', (select jsonb_build_object('target', target, 'result', result) from mafia_actions
                 where game_id = g.id and round = g.round and phase = g.status and actor = v_me),
      'investigations', case when v_in and me.role = 'police' then
          (select coalesce(jsonb_agg(jsonb_build_object('round', round, 'target', target,
              'is_mafia', (result->>'is_mafia')::boolean) order by round), '[]'::jsonb)
           from mafia_actions where game_id = g.id and phase = 'night' and actor = v_me)
        else '[]'::jsonb end),
    'mafia_picks', case when v_in and me.role = 'mafia' and g.status = 'night' then
        (select coalesce(jsonb_agg(jsonb_build_object('actor', a.actor, 'target', a.target)), '[]'::jsonb)
         from mafia_actions a join mafia_players p on p.game_id = a.game_id and p.member_id = a.actor
         where a.game_id = g.id and a.round = g.round and a.phase = 'night' and p.role = 'mafia')
      else null end
  );
end $$;

-- 밑줄로 시작하는 내부 함수는 앱에서 직접 부를 수 없게 막는다
revoke execute on function public._me(uuid) from public, anon, authenticated;
revoke execute on function public._is_host(uuid, uuid) from public, anon, authenticated;
revoke execute on function public._event(uuid) from public, anon, authenticated;
revoke execute on function public._active(uuid, uuid) from public, anon, authenticated;
revoke execute on function public._sq_can(public.song_quiz, uuid) from public, anon, authenticated;
revoke execute on function public._block_after_end() from public, anon, authenticated;
revoke execute on function public._pq_can(public.photo_quiz, uuid) from public, anon, authenticated;
revoke execute on function public._qz_can(public.quiz_games, uuid) from public, anon, authenticated;
revoke execute on function public._poll_json(public.polls, uuid) from public, anon, authenticated;
revoke execute on function public._mafia_winner(uuid) from public, anon, authenticated;
revoke execute on function public._mafia_resolve(uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';
