locals {
  name = "securebank-prod"
  tags = {
    Project     = "SecureBank"
    Environment = "prod"
    ManagedBy   = "Terraform"
  }
}

module "vpc" {
  source               = "../../modules/vpc"
  name                 = local.name
  cidr_block           = "10.20.0.0/16"
  azs                  = ["${var.aws_region}a", "${var.aws_region}b"]
  public_subnet_cidrs  = ["10.20.1.0/24", "10.20.2.0/24"]
  private_subnet_cidrs = ["10.20.11.0/24", "10.20.12.0/24"]
  tags                 = local.tags
}

module "iam" {
  source = "../../modules/iam"
  name   = local.name
  tags   = local.tags
}

module "ecr" {
  source = "../../modules/ecr"
  repositories = [
    "auth-service",
    "account-service",
    "transaction-service",
    "payment-service",
    "fraud-detection-service",
    "notification-service",
    "admin-service",
    "frontend",
    "api-gateway"
  ]
  tags = local.tags
}

module "eks" {
  source           = "../../modules/eks"
  name             = local.name
  cluster_role_arn = module.iam.eks_cluster_role_arn
  nodes_role_arn   = module.iam.eks_nodes_role_arn
  subnet_ids       = module.vpc.private_subnet_ids
  instance_types   = ["t3.large"]
  desired_size     = 3
  min_size         = 2
  max_size         = 6
  tags             = local.tags
}

module "rds" {
  source         = "../../modules/rds"
  name           = local.name
  vpc_id         = module.vpc.vpc_id
  vpc_cidr       = module.vpc.vpc_cidr
  subnet_ids     = module.vpc.private_subnet_ids
  db_password    = var.db_password
  instance_class = "db.t3.small"
  multi_az       = true
  tags           = local.tags
}

module "s3" {
  source      = "../../modules/s3"
  bucket_name = var.backup_bucket_name
  tags        = local.tags
}
