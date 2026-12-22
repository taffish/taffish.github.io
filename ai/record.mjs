// A blank project worksheet, never a record of an actual installation or run.
export function worksheet({v,item},build){
  const {app,version,raw}=v,{container}=raw;
  return {schema:'hub-reproduction-worksheet/1',state:'blank',build,
    reference:{app,version,repository:v.repository,source_commit:item.source_commit,
      launcher:item.versioned_launcher,description:{status:item.status,binding:item.binding??null,profile:item.profile??null,
        revision:item.revision??null,sha256:item.sha256??null},
      image:container?.image?{name:container.image,digest:container.digest??null,
        by_platform:container.platform_digests??null}:null,
      dependencies:raw.dependencies??null},
    local_only:{
      objective:null,original_method:null,accepted_changes:null,
      acceptance:{target:null,unit:null,comparison_rule:null,tolerances:null},
      inputs_with_digests:null,reference_versions_and_digests:null,environment:null,
      actual_software:null,backend:null,platform:null,image_digest:null,
      interface_sha256:null,entry:null,use:null,arguments_and_defaults:null,random_seed:null,
      threads:null,run_record:null,outputs_with_digests:null,observed_differences:null,conclusion:null}};
}
