-- Calendar and prize schedule. Safe to run more than once: existing rows, including
-- anything organizers have edited, are left alone.
insert into public.challenge_config (launch_date) values ('2027-01-04') on conflict do nothing;

insert into public.trail_weeks (week_start, stop_name, prompt, prize_name, prize_type) values
  ('2027-01-04', 'Wailea Coastal Start', 'Pick a route you can come back to throughout the challenge.', null, null),
  ('2027-01-11', 'Kāʻanapali Shoreline', 'Pick a favorite stretch for a walk this week.', 'Honolulu Coffee Company free drink coupon', 'coffee'),
  ('2027-01-18', 'Pāʻia North Shore', 'Fit in a short walk before or after your shift or use a route near home.', null, null),
  ('2027-01-25', 'Kapalua Coastal Trail', 'Change the scenery with a different walking route.', 'Hyatt Regency Maui Yo Maui hat', 'merchandise'),
  ('2027-02-01', 'Wailuku Town Walk', 'Pick a neighborhood route and look for one detail you usually pass by.', null, null),
  ('2027-02-08', 'Māʻalaea Whale Watch', 'Look out over the water on a walk or share a favorite Maui ocean photo.', 'Honolulu Coffee Company free drink coupon', 'coffee'),
  ('2027-02-15', 'Kīhei Swim Week', 'Log a swim at your usual pool or take a walk with a view of the water.', 'Hyatt Regency Maui Aloha Collection pouch', 'merchandise'),
  ('2027-02-22', 'Makawao Art Walk', 'Take a different route and notice something creative along the way.', null, null),
  ('2027-03-01', 'Upcountry Kula', 'Mix up your routine with a ride or a new walking loop.', 'Hyatt Regency Maui Travis Matthew shirt', 'merchandise'),
  ('2027-03-08', 'ʻĪao Valley', 'Take a walk somewhere green or revisit a favorite quiet route.', 'Hyatt Regency Maui Yo Maui hat', 'merchandise'),
  ('2027-03-15', 'Road to Hāna', 'Pick three times this week to build movement into your day.', 'Hyatt Regency Maui Aloha Collection pouch', 'merchandise'),
  ('2027-03-22', 'Haleakalā Sunrise', 'Finish with one more week of movement and share your favorite virtual stop.', 'Hyatt Regency Maui Travis Matthew jacket or shirt', 'merchandise')
on conflict (week_start) do nothing;
