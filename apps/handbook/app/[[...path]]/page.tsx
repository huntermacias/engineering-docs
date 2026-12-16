import { site } from "../site";

export const dynamicParams = false;
export const generateStaticParams = site.generateStaticParams;
export const generateMetadata = site.generateMetadata;
export default site.Page;
