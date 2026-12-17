import type { Metadata } from "next";
import { ApplicationTracker } from "@/components/application-tracker";

export const metadata: Metadata = {
  title: "CareerGraph — Application Tracker",
  description:
    "Track tailored CVs from generation through application, interview, and decision with Table and Kanban views.",
};

export default function TrackerPage() {
  return <ApplicationTracker />;
}
