-- The three starter stories that shipped with the website.
INSERT INTO stories (id, kind, title, hook, body, topic, author_name, status, published_at) VALUES
 ('00000000-0000-4000-8000-000000000001','story','A small welcome to campus','The best parts of school often begin with a conversation.',
  '["A campus is more than classrooms, corridors and timetables. It is the people who make ordinary days memorable.","This publication is a place to share the experiments, teams, performances and small discoveries that make our community what it is."]','campus','Campus Chronicles','PUBLISHED',now()),
 ('00000000-0000-4000-8000-000000000002','story','Stay curious: the science of asking why','Every good discovery starts with a question.',
  '["Science does not begin with having every answer. It begins with noticing something and being curious enough to investigate.","The next time something surprises you, write down the question. It might be the beginning of a great story."]','science','The Editorial Desk','PUBLISHED',now()),
 ('00000000-0000-4000-8000-000000000003','story','Find your people beyond the classroom','Clubs turn shared interests into shared experiences.',
  '["A club can be a place to try something new, practise a skill or meet people you might not otherwise have met.","Whether your interest is art, sport, technology or service, showing up is a good first step."]','clubs','The Editorial Desk','PUBLISHED',now())
ON CONFLICT (id) DO NOTHING;
