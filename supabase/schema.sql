-- ============================================================================
-- 命势 K-LINE · 云同步建表脚本（面向 Supabase 免费层，PostgreSQL 15+）
-- 配套：assets/js/cloud.js（可选适配层，默认休眠） / docs/DB-FREE.md（开通步骤与隐私说明）
-- 用法：Supabase Dashboard → SQL Editor → 新建查询 → 整份粘贴 → Run（可重复执行，幂等）
-- ----------------------------------------------------------------------------
-- 做什么
--   1) 建表 public.mingshi_snapshots：一台设备（一个匿名 device_id）一行，存整份命盘存档
--   2) 开启 RLS：anon 只能读写「请求头 X-Device-Id 等于该行 device_id」的那一行，不能删除
--   3) updated_at 由服务端 now() 写入（不信任客户端时钟），供 90 天清理使用
--   4) pg_cron 每日清理 90 天未更新的快照（免费层可用；没装 pg_cron 则提示并跳过）
--
-- 策略取舍（选的是 B，A 作为降级备选写在文件末尾）
--   B【本脚本默认 · 按请求头匹配行】select/insert/update 三条策略的表达式都是
--        device_id = public.mingshi_device_id()   -- 取请求头 x-device-id
--     风险：anon key 本来就公开在前端页面里，拿到它的人可以「伪造任意 X-Device-Id 头」
--           读写对应 device_id 的行——但 device_id 是客户端随机生成的 122 位 UUID（不可枚举），
--           不知道对方 device_id 就读不到那一行；普通 curl 全表扫描只会拿到 0 行。
--           结论：比 A 明显更难被批量扒取，代价只是多一个请求头（cloud.js 已带），免费层零成本。
--   A【备选 · 匿名整表可读写】using (true)：实现最简单、不依赖 request.headers 透传；
--     风险：任何拿到 anon key 的人都能 select * 拖走全部用户存档、覆盖/清空任意行。
--     存档里含用户自填的称呼、生日、时辰、经历文字——属于个人信息，不建议作为默认。
--   C【最严 · 仅 service_role 写入 + 自建网关校验】anon 完全无权，写走 Edge Function / 自建服务；
--     需要额外写后端代码与（或）登录体系，超出「纯静态 + 免费 + 可选」的范围，未采用。
--   无论 A/B/C：anon key 是公开值，都不是「认证」。真正的防线是「不存高敏信息」+
--   「payload 只放用户自己填的命盘内容」+「90 天自动删」。切勿在 payload 里放身份证号、
--   手机号、住址、照片、账号密码等；并请 eng-legal 在隐私页披露（见 docs/DB-FREE.md 第 7 节）。
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 0. 角色兜底：Supabase 自带 anon / authenticated / service_role；自建 Postgres 时补一个 anon
-- ----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
    raise notice '未找到 anon 角色，已创建空壳角色（仅本脚本用；自建 PostgREST 需另配 authenticator）。';
  end if;
end $$;


-- ----------------------------------------------------------------------------
-- 1. 表：一台设备一行，整份存档放 jsonb
--    device_id   'd-' + UUID（cloud.js 生成，随机、不含任何个人信息）
--    payload     {profile, records, journal, savedAt} 原样；用户清空命盘时写 {cleared:true}
--    updated_at  服务端时间（触发器强制 now()），90 天清理按它判断
--    app_version 前端适配层版本，便于日后迁移
-- ----------------------------------------------------------------------------
create table if not exists public.mingshi_snapshots (
  device_id   text        primary key,
  payload     jsonb       not null,
  updated_at  timestamptz not null default now(),
  app_version text,
  constraint mingshi_snapshots_device_fmt      check (device_id ~ '^[A-Za-z0-9_-]{8,64}$'),
  constraint mingshi_snapshots_payload_is_obj  check (jsonb_typeof(payload) = 'object'),
  constraint mingshi_snapshots_payload_size    check (pg_column_size(payload) <= 65536),
  constraint mingshi_snapshots_appver_len      check (app_version is null or char_length(app_version) <= 32)
);

comment on table  public.mingshi_snapshots is '命势 K-LINE 命盘存档快照：一设备一行（匿名 device_id），90 天未更新自动清理';
comment on column public.mingshi_snapshots.payload is '整份存档 {profile, records, journal, savedAt}；清空命盘后为 {cleared:true, clearedAt}';

-- 清理用（按 device_id 查走主键，不需要额外索引）
create index if not exists mingshi_snapshots_updated_at_idx on public.mingshi_snapshots (updated_at);


-- ----------------------------------------------------------------------------
-- 2. updated_at 一律用服务端时间：客户端传什么都会被覆盖，避免改本机时钟绕过 90 天清理
-- ----------------------------------------------------------------------------
create or replace function public.mingshi_snapshots_touch()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_mingshi_snapshots_touch on public.mingshi_snapshots;
create trigger trg_mingshi_snapshots_touch
  before insert or update on public.mingshi_snapshots
  for each row execute function public.mingshi_snapshots_touch();


-- ----------------------------------------------------------------------------
-- 3. 请求头里的设备 ID（PostgREST 把请求头放进 GUC request.headers，键名小写）
--    非 PostgREST 环境（直接 psql）里返回 ''，策略恒不匹配 → 只有 postgres/service_role 能访问
-- ----------------------------------------------------------------------------
create or replace function public.mingshi_device_id()
returns text
language sql
stable
as $$
  select coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-device-id', '')
$$;

comment on function public.mingshi_device_id() is '取 PostgREST 请求头 x-device-id；RLS 用它把 anon 限制在自己的 device_id 行';


-- ----------------------------------------------------------------------------
-- 4. RLS：开启，并只给 anon 三条「匹配自己 device_id」的策略；不建 delete 策略
-- ----------------------------------------------------------------------------
alter table public.mingshi_snapshots enable row level security;

drop policy if exists "mingshi_snapshots_select_own" on public.mingshi_snapshots;
create policy "mingshi_snapshots_select_own"
  on public.mingshi_snapshots
  for select
  to anon
  using (device_id = public.mingshi_device_id());

drop policy if exists "mingshi_snapshots_insert_own" on public.mingshi_snapshots;
create policy "mingshi_snapshots_insert_own"
  on public.mingshi_snapshots
  for insert
  to anon
  with check (device_id = public.mingshi_device_id());

drop policy if exists "mingshi_snapshots_update_own" on public.mingshi_snapshots;
create policy "mingshi_snapshots_update_own"
  on public.mingshi_snapshots
  for update
  to anon
  using (device_id = public.mingshi_device_id())
  with check (device_id = public.mingshi_device_id());

-- 故意不建 DELETE 策略：anon 删不了任何行（RLS 下无策略 = 拒绝）。
-- 删除只有两条路：90 天清理（pg_cron，postgres 角色）或在 Dashboard / SQL Editor 手动 delete。


-- ----------------------------------------------------------------------------
-- 5. 表级权限：anon 只留 select / insert / update（Supabase 默认会给 anon 全权限，这里收紧）
-- ----------------------------------------------------------------------------
do $$
begin
  revoke all on table public.mingshi_snapshots from public;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on table public.mingshi_snapshots from anon;
    grant select, insert, update on table public.mingshi_snapshots to anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table public.mingshi_snapshots from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on table public.mingshi_snapshots to service_role;
  end if;
end $$;


-- ----------------------------------------------------------------------------
-- 6. 保留期：90 天未更新自动删（先手动清一次；再用 pg_cron 每天 03:17 UTC 清）
--    Supabase 免费层自带 pg_cron；也可在 Dashboard → Integrations → Cron 里开。
-- ----------------------------------------------------------------------------
delete from public.mingshi_snapshots where updated_at < now() - interval '90 days';

do $cleanup$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice '当前实例没有 pg_cron 扩展：已跳过定时清理，请定期手动执行 DELETE ... updated_at < now() - interval ''90 days''。';
    return;
  end if;
  begin
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule(
      'mingshi-snapshots-cleanup-90d',
      '17 3 * * *',
      $cmd$ delete from public.mingshi_snapshots where updated_at < now() - interval '90 days' $cmd$
    );
    raise notice '已排程 pg_cron 任务 mingshi-snapshots-cleanup-90d：每天 03:17（UTC）删除 90 天未更新的快照。';
  exception when others then
    raise notice 'pg_cron 排程未成功（%）。请到 Dashboard → Integrations → Cron 启用 pg_cron 后重跑本段；或改为每日手动执行上面的 DELETE。', sqlerrm;
  end;
end
$cleanup$;


-- ============================================================================
-- 7. 验证（在 SQL Editor 里逐条跑，期望值写在注释里）
-- ============================================================================
-- 表存在且 RLS 已开 → relrowsecurity = true
--   select relname, relrowsecurity from pg_class where relname = 'mingshi_snapshots';
--
-- 三条策略、角色 {anon} → select_own / insert_own / update_own
--   select policyname, cmd, roles from pg_policies where schemaname = 'public' and tablename = 'mingshi_snapshots' order by policyname;
--
-- 清理任务在册 → 1 行，active = true（没装 pg_cron 时这条会报 relation "cron.job" does not exist，属正常）
--   select jobname, schedule, active from cron.job where jobname = 'mingshi-snapshots-cleanup-90d';
--
-- 行数与体积（免费层 500 MB 数据库；单行 ≤ 64 KB，正常几百行也只有几 MB）
--   select count(*) as rows, pg_size_pretty(pg_total_relation_size('public.mingshi_snapshots')) as total_size from public.mingshi_snapshots;
--
-- 端到端自测（匿名视角，可选）：在浏览器控制台执行
--   await MingshiCloud.push(); await MingshiCloud.pull(); MingshiCloud.getStatus();
-- 期望：push 返回 {ok:true, status:201}；getStatus().lastError === ''；SQL Editor 里 select count(*) 看到 1 行。
-- 若 push 返回 {ok:false, error:'http', status:403}：多半是 RLS 策略/请求头未生效，见文件末尾「备选 A」。
-- ============================================================================


-- ============================================================================
-- 8. 回滚 / 彻底清除
-- ============================================================================
-- 只停用同步：不用动数据库，删掉 index.html 里的 window.MINGSHI_CLOUD 配置行即可（见 docs/DB-FREE.md 第 9 节）。
-- 清空全部云端存档（保留表和策略）：
--   delete from public.mingshi_snapshots;
-- 删掉某台设备的数据（用户要求删除时；device_id 可在其浏览器 localStorage['mingshi.kline.device'] 或 getStatus().deviceId 看到）：
--   delete from public.mingshi_snapshots where device_id = '把 device_id 填这里';
-- 整表拆除（含定时任务）：
--   select cron.unschedule('mingshi-snapshots-cleanup-90d');          -- 没装 pg_cron 则跳过此行
--   drop table if exists public.mingshi_snapshots cascade;
--   drop function if exists public.mingshi_snapshots_touch() cascade;
--   drop function if exists public.mingshi_device_id() cascade;
--   revoke all on schema public from anon;                            -- 仅当本库没别的用途时
-- ============================================================================


-- ============================================================================
-- 附：备选 A（降级用，默认不要执行）
-- 适用场景：确认你的 PostgREST/网关没有透传 request.headers（表现为 pull 永远返回 []、
-- push 返回 401/403，且 getStatus().lastError 为 http-403），又急着先跑通同步。
-- 做法：注释掉上面的三条 *_own 策略，再执行下面三条。风险见文件头「策略取舍 A」：
-- 任何拿到 anon key 的人都能整表读写——只适合确认「数据低敏 + 可随时公开」的场合。
-- ============================================================================
-- drop policy if exists "mingshi_snapshots_select_own" on public.mingshi_snapshots;
-- drop policy if exists "mingshi_snapshots_insert_own" on public.mingshi_snapshots;
-- drop policy if exists "mingshi_snapshots_update_own" on public.mingshi_snapshots;
--
-- create policy "mingshi_snapshots_select_open"
--   on public.mingshi_snapshots for select to anon using (true);
-- create policy "mingshi_snapshots_insert_open"
--   on public.mingshi_snapshots for insert to anon with check (true);
-- create policy "mingshi_snapshots_update_open"
--   on public.mingshi_snapshots for update to anon using (true) with check (true);
-- （依旧不建 delete 策略；updated_at 触发器与 90 天清理不受影响。）
