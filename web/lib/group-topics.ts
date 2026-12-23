export type GroupTopic = {
  id: string;
  title: string;
  /** Column heading for the groups. */
  group: string;
  /** What the search box looks for. */
  plural: string;
  /** One short line under the title. */
  note: string;
  /** What keeps a chart from being misread, printed under it. */
  caution?: string;
  /** Name of a row that is a remainder rather than a group, so never ranked. */
  residual?: string;
  /** Who the shares are of, where that is not every resident. */
  base?: string;
  /** The place's count of those people, where that is not its population. */
  total?: "workers" | "children";
  /** Added after "women" or "men" to say who a share by sex is of. */
  who?: string;
  /** Its topic in the reader and on the comparison page. */
  topic?: string;
};

/** How many people a topic's groups add up to in a place. */
export const peopleIn = (
  t: GroupTopic,
  p: { values: number[]; workers: number; children: number },
) => (t.total ? p[t.total] : p.values[5]);

// The census office's own rule in these two tables. A missing group is therefore
// not a zero, and "Others" is not the same people from one place to the next.
const others = "Others includes groups with fewer than ten people here.";

export const groupTopics: GroupTopic[] = [
  {
    id: "population_by_religion",
    title: "Religion",
    group: "Religion",
    plural: "religions",
    note: "Residents by religion.",
  },
  {
    id: "population_by_mother_tongue",
    title: "Mother tongue",
    group: "Mother tongue",
    plural: "mother tongues",
    note: "Residents by first language.",
    caution: others,
    residual: "Others",
  },
  {
    id: "population_by_caste_ethnicity",
    title: "Caste and ethnicity",
    group: "Caste or ethnic group",
    plural: "caste and ethnic groups",
    note: "Residents by caste or ethnic group.",
    caution: others,
    residual: "Others",
  },
  {
    id: "population_by_industry",
    title: "Work by industry",
    group: "Industry",
    plural: "industries",
    note: "People aged 10+ who worked in the past year.",
    caution: "Includes seasonal work.",
    residual: "Not stated",
    base: "people who worked",
    total: "workers",
    who: " who worked",
  },
  {
    id: "population_by_school_attendance",
    title: "School attendance",
    group: "Attendance",
    plural: "answers",
    note: "Children aged 5 to 14, in school or not.",
    caution: "Attending includes early childhood classes.",
    residual: "Not stated",
    base: "children aged 5 to 14",
    total: "children",
    who: " aged 5 to 14",
    topic: "Education",
  },
];
