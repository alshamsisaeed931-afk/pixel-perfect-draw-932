DROP POLICY "Signed-in racers can see usernames" ON public.profiles;
CREATE POLICY "See own and connected racers" ON public.profiles FOR SELECT TO authenticated USING (
  id = (select auth.uid())
  OR id IN (SELECT addressee FROM public.friendships WHERE requester = (select auth.uid()))
  OR id IN (SELECT requester FROM public.friendships WHERE addressee = (select auth.uid()))
  OR id IN (SELECT guest FROM public.races WHERE host = (select auth.uid()))
  OR id IN (SELECT host FROM public.races WHERE guest = (select auth.uid()))
);