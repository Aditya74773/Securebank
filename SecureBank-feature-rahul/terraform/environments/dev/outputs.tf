output "eks_cluster_name" { value = module.eks.cluster_name }
output "eks_cluster_endpoint" { value = module.eks.cluster_endpoint }
output "rds_endpoint" { value = module.rds.rds_endpoint }
output "ecr_repository_urls" { value = module.ecr.repository_urls }
output "backup_bucket_name" { value = module.s3.bucket_name }
