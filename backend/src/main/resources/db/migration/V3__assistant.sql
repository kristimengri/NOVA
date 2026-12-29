create table ai_conversations (
    owner_id uuid not null references users on delete cascade,
    id uuid not null default gen_random_uuid(),
    title varchar(120) not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key(owner_id,id)
);
create index ai_recent on ai_conversations(owner_id,updated_at desc);
create table ai_messages (
    owner_id uuid not null,
    id uuid not null default gen_random_uuid(),
    conversation_id uuid not null,
    role varchar(10) not null check(role in ('user','assistant')),
    content text not null check(length(content) between 1 and 32000),
    proposal jsonb,
    confirmed boolean not null default false,
    created_at timestamptz not null default clock_timestamp(),
    primary key(owner_id,id),
    foreign key(owner_id,conversation_id) references ai_conversations on delete cascade,
    check(proposal is null or (role='assistant' and jsonb_typeof(proposal)='object')),
    check(not confirmed or proposal is not null)
);
create index ai_history on ai_messages(owner_id,conversation_id,created_at desc,id);
create table ai_usage (
    owner_id uuid not null,
    request_id uuid not null,
    model varchar(160) not null,
    status varchar(12) not null default 'pending' check(status in ('pending','succeeded','failed')),
    tokens integer check(tokens >= 0),
    created_at timestamptz not null default now(),
    primary key(owner_id,request_id),
    foreign key(owner_id,request_id) references ai_messages on delete cascade
);
create index ai_quota on ai_usage(owner_id,created_at desc);
create index note_lookup on notes using gin(to_tsvector('simple',title || ' ' || body)) where not archived;
