CREATE TABLE "physics_reports" (
	"question" varchar(40) NOT NULL,
	"issue" varchar(16) NOT NULL,
	"submitted" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "physics_reports_question_issue_pk" PRIMARY KEY("question","issue"),
	CONSTRAINT "physics_reports_question_id_check" CHECK ("physics_reports"."question" ~ '^crawler_[a-f0-9]{32}$'),
	CONSTRAINT "physics_reports_issue_check" CHECK ("physics_reports"."issue" in ('难度偏高', '难度偏低', '单元或标签有误', '题干或配图异常', '答案有误'))
);
