import { PlaceSchools, SchoolsTopicSection } from "@/components/schools/SchoolsSection";
import { SchoolsIndicatorProfile } from "@/components/indicator/SchoolsIndicatorProfile";
import type { DatasetSections } from "@/lib/registry";
import { onPlace } from "./data";

export const indicatorPages: DatasetSections["indicatorPages"] = {
  schools: SchoolsIndicatorProfile,
  school_students: SchoolsIndicatorProfile,
  community_school_teachers: SchoolsIndicatorProfile,
  community_school_students_per_teacher: SchoolsIndicatorProfile,
};

export const topicSections: DatasetSections["topicSections"] = [
  {
    topic: "education",
    id: "schools",
    label: "Schools",
    order: 20,
    Section: SchoolsTopicSection,
  },
];

export const placeSections: DatasetSections["placeSections"] = [
  { id: "schools", label: "Schools", order: 8, shows: onPlace, Section: PlaceSchools },
];
