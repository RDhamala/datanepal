import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { liveTopics, topicBySlug } from "@/lib/data";
import { nepalTitle, topicDescription } from "@/lib/seo";
import { TopicHub } from "@/components/topic/TopicHub";

/*
  Topic hub. The template lives in components/topic/TopicHub; what differs
  between topics is a few lines of configuration there, not layout.
*/

type Params = { topic: string };

export async function generateStaticParams(): Promise<Params[]> {
  return (await liveTopics()).map((t) => ({ topic: t.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { topic } = await params;
  const t = await topicBySlug(topic);
  if (!t) return {};
  return {
    title: nepalTitle(t.name_en),
    description: topicDescription(t),
  };
}

export default async function TopicPage({ params }: { params: Promise<Params> }) {
  const { topic } = await params;
  const t = await topicBySlug(topic);
  if (!t || t.status !== "live") notFound();
  return <TopicHub topic={t} />;
}
