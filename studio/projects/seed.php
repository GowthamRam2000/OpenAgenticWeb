<?php
// Independent acceptance data in a fresh local Kanboard instance only.
require getcwd().'/app/common.php';
$project = $container['projectModel']->create(['name'=>$argv[1]], 1, true);
if (!$project) throw new Exception('Unable to initialize project');
foreach(array_slice($argv,2) as $title) {
  if (!$container['taskCreationModel']->create(['project_id'=>$project,'owner_id'=>1,'creator_id'=>1,'title'=>$title])) throw new Exception('Unable to initialize task');
}
$member = $container['userModel']->create(['username'=>'member','password'=>'local-member-fixture','role'=>'app-user']);
if (!$member || !$container['projectUserRoleModel']->addUser($project,$member,'project-member')) throw new Exception('Unable to add regular member');
$private = $container['projectModel']->create(['name'=>'Restricted workspace','is_private'=>1],1,true);
if (!$private) throw new Exception('Unable to seed isolated workspace');
